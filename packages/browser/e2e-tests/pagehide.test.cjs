const assert = require('node:assert/strict')
const { once } = require('node:events')
const { readFileSync } = require('node:fs')
const { createServer } = require('node:http')
const { join } = require('node:path')
const { test } = require('node:test')
const { chromium } = require('playwright')

const sdk = readFileSync(join(__dirname, '../dist/umd/index.js'))

for (const replay of [false, true]) {
  test(
    `pagehide event reaches the collector ${replay ? 'after replay' : 'with keepalive'}`,
    { timeout: 15000 },
    async (t) => {
      const { promise: receipt, resolve } = Promise.withResolvers()
      const server = createServer((req, res) => {
        if (req.url === '/sdk.js') {
          res
            .writeHead(200, { 'Content-Type': 'application/javascript' })
            .end(sdk)
        } else if (req.url === '/v1/track') {
          let body = ''
          req.on('data', (chunk) => {
            body += chunk
          })
          req.on('end', () => {
            res.writeHead(200).end('{}')
            resolve(JSON.parse(body))
          })
        } else {
          res
            .writeHead(200, { 'Content-Type': 'text/html' })
            .end('<script src="/sdk.js"></script>')
        }
      })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      t.after(() => {
        server.closeAllConnections()
        server.close()
      })

      const browser = await chromium.launch()
      t.after(() => browser.close())
      const page = await browser.newPage()
      const url = `http://127.0.0.1:${server.address().port}`
      const load = ({ replay, trackOnPagehide }) =>
        window.HtEvents.HtEventsBrowser.standalone('test', {
          apiHost: location.host,
          protocol: 'http',
          disableClientPersistence: !replay,
          updateCDNSettings(settings) {
            if (!replay) {
              settings.integrations['Hightouch.io'].deliveryStrategy.config = {
                keepalive: true,
              }
            }
            return settings
          },
        }).then((analytics) => {
          if (!trackOnPagehide) return
          analytics.on('dispatch_start', ({ event }) => {
            sessionStorage.setItem('exit-message-id', event.messageId)
          })
          // Register after SDK initialization so its first checkpoint has already run.
          window.addEventListener('pagehide', () => {
            if (replay)
              Object.defineProperty(navigator, 'onLine', { value: false })
            void analytics.track('Exit')
          })
        })

      await page.goto(url)
      await page.evaluate(load, { replay, trackOnPagehide: true })
      await page.goto('about:blank')
      await page.goto(url)
      const messageId = await page.evaluate(() =>
        sessionStorage.getItem('exit-message-id')
      )
      assert.ok(messageId, 'the application tracked an event during pagehide')
      if (replay) {
        const checkpointIds = await page.evaluate(() =>
          JSON.parse(
            localStorage.getItem(
              'persisted-queue:v1:test:dest-Hightouch.io:items'
            ) ?? '[]'
          ).map(({ event }) => event.messageId)
        )
        assert.deepEqual(checkpointIds, [messageId])
        await page.evaluate(load, { replay, trackOnPagehide: false })
      }
      const delivered = await receipt
      assert.equal(delivered.event, 'Exit')
      assert.equal(delivered.messageId, messageId)
    }
  )
}
