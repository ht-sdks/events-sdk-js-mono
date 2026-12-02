import { Facade } from '@segment/facade'
import { Analytics } from '../../core/analytics'
import { LegacySettings } from '../../browser'
import { isOffline } from '../../core/connection'
import { Context } from '../../core/context'
import { Plugin } from '../../core/plugin'
import { PriorityQueue } from '../../lib/priority-queue'
import { PersistedPriorityQueue } from '../../lib/priority-queue/persisted'
import { isPageHiding } from '../../lib/on-page-change'
import { toFacade } from '../../lib/to-facade'
import batch, { BatchingDispatchConfig } from './batched-dispatcher'
import standard, { StandardDispatcherConfig } from './fetch-dispatcher'
import { normalize } from './normalize'
import { scheduleFlush } from './schedule-flush'
import { HIGHTOUCH_API_HOST } from '../../core/constants'

type DeliveryStrategy =
  | {
      strategy?: 'standard'
      config?: StandardDispatcherConfig
    }
  | {
      strategy?: 'batching'
      config?: BatchingDispatchConfig
    }

export type HightouchioSettings = {
  apiKey: string
  apiHost?: string
  protocol?: 'http' | 'https'

  addBundledMetadata?: boolean
  unbundledIntegrations?: string[]
  bundledConfigIds?: string[]
  unbundledConfigIds?: string[]

  maybeBundledConfigIds?: Record<string, string[]>

  deliveryStrategy?: DeliveryStrategy
}

type JSON = ReturnType<Facade['json']>

function onAlias(analytics: Analytics, json: JSON): JSON {
  const user = analytics.user()
  json.previousId =
    json.previousId ?? json.from ?? user.id() ?? user.anonymousId()
  json.userId = json.userId ?? json.to
  delete json.from
  delete json.to
  return json
}

export function hightouchio(
  analytics: Analytics,
  settings?: HightouchioSettings,
  integrations?: LegacySettings['integrations']
): Plugin {
  const inflightEvents = new Set<Context>()
  const writeKey = settings?.apiKey ?? ''

  const buffer = analytics.options.disableClientPersistence
    ? new PriorityQueue<Context>(analytics.queue.queue.maxAttempts, [])
    : new PersistedPriorityQueue(
        analytics.queue.queue.maxAttempts,
        `${writeKey}:dest-Hightouch.io`,
        () => Array.from(inflightEvents)
      )

  const flushing = false

  const apiHost = settings?.apiHost ?? HIGHTOUCH_API_HOST
  const protocol = settings?.protocol ?? 'https'
  const remote = `${protocol}://${apiHost}`

  const deliveryStrategy = settings?.deliveryStrategy
  const batched =
    deliveryStrategy?.strategy === 'batching'
      ? batch(apiHost, deliveryStrategy.config, protocol)
      : undefined
  const client = standard(deliveryStrategy?.config as StandardDispatcherConfig)

  async function send(ctx: Context): Promise<Context> {
    if (isPageHiding() && buffer instanceof PersistedPriorityQueue) {
      buffer.checkpointPending(ctx)
    }

    if (isOffline()) {
      buffer.push(ctx)
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      scheduleFlush(flushing, buffer, hightouch, scheduleFlush)
      return ctx
    }

    inflightEvents.add(ctx)

    const eventType = ctx.event.type

    let json = toFacade(ctx.event).json()

    if (ctx.event.type === 'track') {
      delete json.traits
    }

    if (ctx.event.type === 'alias') {
      json = onAlias(analytics, json)
    }

    async function handle(request: Promise<unknown>): Promise<void> {
      try {
        const result = (await request) as Response | undefined
        if (result?.ok === false) {
          const { status } = result
          if (
            status === 408 ||
            status === 429 ||
            (status >= 500 && status < 600)
          ) {
            const reason = `HTTP ${status} for message ${ctx.event.messageId}`
            if (analytics.options.retryQueue) throw new Error(reason)
            ctx.setFailedDelivery({ reason })
            ctx.log('error', reason)
          }
        }
        if (result?.ok && buffer instanceof PersistedPriorityQueue)
          buffer.acknowledge(ctx)
      } catch (error) {
        if (buffer.pushWithBackoff(ctx)) {
          // eslint-disable-next-line @typescript-eslint/no-use-before-define
          scheduleFlush(flushing, buffer, hightouch, scheduleFlush)
        } else {
          ctx.setFailedDelivery({ reason: error })
        }
      } finally {
        inflightEvents.delete(ctx)
      }
    }

    const url = `${remote}/v1/${eventType}`
    const body = normalize(analytics, json, settings, integrations)
    if (batched) await batched.dispatch(url, body, handle)
    else await handle(client.dispatch(url, body))
    return ctx
  }

  const hightouch: Plugin = {
    name: 'Hightouch.io',
    type: 'after',
    version: '0.1.0',
    isLoaded: (): boolean => true,
    load: (): Promise<void> => Promise.resolve(),
    track: send,
    identify: send,
    page: send,
    alias: send,
    group: send,
    screen: send,
  }

  // Buffer may already have items if they were previously stored in localStorage.
  // Start flushing them immediately.
  if (buffer.todo) {
    scheduleFlush(flushing, buffer, hightouch, scheduleFlush)
  }

  return hightouch
}
