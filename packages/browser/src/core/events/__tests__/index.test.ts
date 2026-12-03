import uuid from '@lukeed/uuid'
import { range, uniq } from 'lodash'
import { EventFactory } from '..'
import { getDefaultPageContext } from '../../page'
import { CookieStorage } from '../../storage'
import { User } from '../../user'
import { HightouchEvent, Options } from '../interfaces'

describe('Event Factory', () => {
  let user: User
  let factory: EventFactory
  const historyKey = 'htjs_sesh_history'

  const shoes = { product: 'shoes', total: '$35', category: 'category' }
  const shopper = { totalSpent: 100 }

  const defaultContext = {
    page: getDefaultPageContext(),
  }

  beforeEach(() => {
    user = new User({ sessions: { autoTrack: false } })
    user.reset()
    localStorage.removeItem(historyKey)
    new CookieStorage().remove(historyKey)
    factory = new EventFactory(user)
    defaultContext.page = getDefaultPageContext()
  })

  describe('alias', () => {
    test('creates alias events', () => {
      const alias = factory.alias('netto', 'netto farah')

      expect(alias.type).toEqual('alias')
      expect(alias.event).toBeUndefined()

      expect(alias.userId).toEqual('netto')
      expect(alias.previousId).toEqual('netto farah')
    })

    it('does not accept traits or properties', () => {
      const alias = factory.alias('netto', 'netto farah')
      expect(alias.traits).toBeUndefined()
      expect(alias.properties).toBeUndefined()
    })
  })

  describe('group', () => {
    test('creates group events', () => {
      const group = factory.group('userId', { coolkids: true })

      expect(group.traits).toEqual({ coolkids: true })
      expect(group.type).toEqual('group')
      expect(group.event).toBeUndefined()
    })

    it('accepts traits', () => {
      const group = factory.group('netto', shopper)
      expect(group.traits).toEqual(shopper)
    })

    it('sets the groupId to the message', () => {
      const group = factory.group('coolKidsId', { coolkids: true })
      expect(group.groupId).toEqual('coolKidsId')
    })
  })

  describe('page', () => {
    test('creates page events', () => {
      const page = factory.page('category', 'name')
      expect(page.traits).toBeUndefined()
      expect(page.type).toEqual('page')
      expect(page.event).toBeUndefined()
      expect(page.name).toEqual('name')
      expect(page.category).toEqual('category')
    })

    it('accepts properties', () => {
      const page = factory.page('category', 'name', shoes)
      expect(page.properties).toEqual(expect.objectContaining(shoes))
    })

    it('ignores category and page if not passed in', () => {
      const page = factory.page(null, null)
      expect(page.category).toBeUndefined()
      expect(page.name).toBeUndefined()
    })
  })

  describe('identify', () => {
    test('creates identify events', () => {
      const identify = factory.identify('Netto', shopper)
      expect(identify.traits).toEqual(shopper)
      expect(identify.properties).toBeUndefined()
      expect(identify.type).toEqual('identify')
      expect(identify.event).toBeUndefined()
    })
  })

  describe('track', () => {
    test('creates track events', () => {
      const track = factory.track('Order Completed', shoes)
      expect(track.event).toEqual('Order Completed')
      expect(track.properties).toEqual(shoes)
      expect(track.traits).toBeUndefined()
      expect(track.type).toEqual('track')
    })

    test('adds a message id', () => {
      const track = factory.track('Order Completed', shoes)
      expect(track.messageId).not.toContain('ajs-next')
    })

    test('adds a timestamp', () => {
      const track = factory.track('Order Completed', shoes)
      expect(track.timestamp).toBeInstanceOf(Date)
    })

    test('adds a random message id even when random is mocked', () => {
      jest.useFakeTimers()
      jest.spyOn(uuid, 'v4').mockImplementation(() => 'abc-123')
      // fake timer and fake uuid => equal
      expect(factory.track('Order Completed', shoes).messageId).toEqual(
        factory.track('Order Completed', shoes).messageId
      )

      // restore uuid function => not equal
      jest.restoreAllMocks()
      expect(factory.track('Order Completed', shoes).messageId).not.toEqual(
        factory.track('Order Completed', shoes).messageId
      )

      // restore timers function => not equal
      jest.useRealTimers()

      expect(factory.track('Order Completed', shoes).messageId).not.toEqual(
        factory.track('Order Completed', shoes).messageId
      )
    })

    test('message ids are random', () => {
      const ids = range(0, 200).map(
        () => factory.track('Order Completed', shoes).messageId
      )

      expect(uniq(ids)).toHaveLength(200)
    })

    test('sets an user id', () => {
      user.identify('007')

      const track = factory.track('Order Completed', shoes)
      expect(track.userId).toEqual('007')
    })

    test('sets an anonymous id', () => {
      const track = factory.track('Order Completed', shoes)
      expect(track.userId).toBeUndefined()
      expect(track.anonymousId).toEqual(user.anonymousId())
    })

    test('sets options in the context', () => {
      const track = factory.track('Order Completed', shoes, {
        opt1: true,
      })
      expect(track.context).toEqual({ ...defaultContext, opt1: true })
    })

    test('sets context correctly if property arg is undefined', () => {
      const track = factory.track('Order Completed', undefined, {
        context: { page: { path: '/custom' } },
      })

      expect(track.context?.page).toEqual({
        ...defaultContext.page,
        path: '/custom',
      })
    })

    test('sets integrations', () => {
      const track = factory.track(
        'Order Completed',
        shoes,
        {},
        {
          amplitude: false,
        }
      )

      expect(track.integrations).toEqual({ amplitude: false })
    })

    test('merges integrations from `options` and `integrations`', () => {
      const track = factory.track(
        'Order Completed',
        shoes,
        {
          opt1: true,
          integrations: {
            amplitude: false,
          },
        },
        {
          googleAnalytics: true,
          amplitude: true,
        }
      )

      expect(track.integrations).toEqual({
        googleAnalytics: true,
        amplitude: false,
      })
    })

    test('do not send integration settings overrides from initialization', () => {
      const track = factory.track(
        'Order Completed',
        shoes,
        {
          integrations: {
            Amplitude: {
              sessionId: 'session_123',
            },
          },
        },
        {
          'Hightouch.io': {
            apiHost: 'custom',
          },
          GoogleAnalytics: false,

          'Customer.io': {},
        }
      )

      expect(track.integrations).toEqual({
        // do not pass Hightouch.io global settings
        'Hightouch.io': true,
        // accept amplitude event level settings
        Amplitude: {
          sessionId: 'session_123',
        },
        // pass along google analytics setting
        GoogleAnalytics: false,
        // empty objects are still valid
        'Customer.io': true,
      })
    })

    test('should move foreign options into `context`', () => {
      const track = factory.track('Order Completed', shoes, {
        opt1: true,
        opt2: '🥝',
        integrations: {
          amplitude: false,
        },
      })

      expect(track.context).toEqual({
        ...defaultContext,
        opt1: true,
        opt2: '🥝',
      })
    })

    test('should not move known options into `context`', () => {
      const track = factory.track('Order Completed', shoes, {
        opt1: true,
        opt2: '🥝',
        integrations: {
          amplitude: false,
        },
        anonymousId: 'anon-1',
        timestamp: new Date(),
      })

      expect(track.context).toEqual({
        ...defaultContext,
        opt1: true,
        opt2: '🥝',
      })
    })

    test('accepts an anonymous id', () => {
      const track = factory.track('Order Completed', shoes, {
        anonymousId: 'anon-1',
      })

      expect(track.context).toEqual(defaultContext)
      expect(track.anonymousId).toEqual('anon-1')
    })

    test('accepts a timestamp', () => {
      const timestamp = new Date()
      const track = factory.track('Order Completed', shoes, {
        timestamp,
      })

      expect(track.context).toEqual(defaultContext)
      expect(track.timestamp).toEqual(timestamp)
    })

    test('accepts traits', () => {
      const track = factory.track('Order Completed', shoes, {
        traits: {
          cell: '📱',
        },
      })

      expect(track.context?.traits).toEqual({
        cell: '📱',
      })
    })

    test('accepts a context object', () => {
      const track = factory.track('Order Completed', shoes, {
        context: {
          library: {
            name: 'ajs-next',
            version: '0.1.0',
          },
        },
      })

      expect(track.context).toEqual({
        ...defaultContext,
        library: {
          name: 'ajs-next',
          version: '0.1.0',
        },
      })
    })

    test('merges a context object', () => {
      const track = factory.track('Order Completed', shoes, {
        foreignProp: '🇧🇷',
        context: {
          innerProp: '👻',
          library: {
            name: 'ajs-next',
            version: '0.1.0',
          },
        },
      })

      expect(track.context).toEqual({
        ...defaultContext,
        library: {
          name: 'ajs-next',
          version: '0.1.0',
        },
        foreignProp: '🇧🇷',
        innerProp: '👻',
      })
    })

    // eslint-disable-next-line jest/no-disabled-tests
    describe.skip('anonymousId', () => {
      // TODO: the code should be fixed so that these tests can pass -- this eventFactory does not seem to handle these edge cases well.
      // When an event is dispatched, there are four places anonymousId can live: event.anonymousId, event.options.anonymousId, event.context.anonymousId, and the user object / localStorage.
      // It would be good to have a source of truth
      test('accepts an anonymousId', () => {
        const track = factory.track('Order Completed', shoes, {
          anonymousId: 'foo',
        })
        expect(track.anonymousId).toBe('foo')
        expect(track.context?.anonymousId).toBe('foo')
      })

      test('custom passed anonymousId should set global user instance', () => {
        const id = Math.random().toString()
        factory.track('Order Completed', shoes, {
          anonymousId: id,
        })
        expect(user.anonymousId()).toBe(id)
      })

      test('if two different anonymousIds are passed, should use one on the event', () => {
        const track = factory.track('Order Completed', shoes, {
          anonymousId: 'bar',
          context: {
            anonymousId: 'foo',
          },
        })
        expect(track.context?.anonymousId).toBe('bar')
        expect(track.anonymousId).toBe('bar')
      })

      test('should set an anonymousId passed from the context on the event', () => {
        const track = factory.track('Order Completed', shoes, {
          context: {
            anonymousId: 'foo',
          },
        })
        expect(track.context?.anonymousId).toBe('foo')
        expect(track.anonymousId).toBe('foo')
      })
    })
  })

  describe('normalize', function () {
    const msg: HightouchEvent = { type: 'track' }
    const opts: Options = (msg.options = {})

    describe('message', function () {
      it('should merge original with normalized', function () {
        msg.userId = 'user-id'
        opts.integrations = { Hightouch: true }
        const normalized = factory['normalize'](msg)

        expect(normalized.messageId?.length).toBeGreaterThanOrEqual(32) // 'ajs-next-md5(content + [UUID])'
        delete normalized.messageId

        expect(normalized.timestamp).toBeInstanceOf(Date)
        delete normalized.timestamp

        expect(normalized).toStrictEqual({
          integrations: { Hightouch: true },
          type: 'track',
          userId: 'user-id',
          context: defaultContext,
        })
      })
    })
  })

  describe('Page context augmentation', () => {
    // minimal tests -- more tests should be specifically around addPageContext
    factory = new EventFactory(new User())
    it('adds a default pageContext if pageContext is not defined', () => {
      const event = factory.identify('foo')
      expect(event.context?.page).toEqual(defaultContext.page)
    })

    const pageCtx = { ...defaultContext.page, title: 'foo test' }
    test.each([
      factory.identify('foo', undefined, undefined, undefined, {
        ...pageCtx,
      }),
      factory.track('foo', undefined, undefined, undefined, {
        ...pageCtx,
      }),
      factory.group('foo', undefined, undefined, undefined, {
        ...pageCtx,
      }),
      factory.page('foo', 'bar', undefined, undefined, undefined, {
        ...pageCtx,
      }),
      factory.alias('foo', 'bar', undefined, undefined, { ...pageCtx }),
    ])(`$type: Event has the expected page properties`, async (event) => {
      expect(event.context?.page).toEqual(pageCtx)
    })
  })

  describe('Session context augmentation', () => {
    it.each([undefined, 1234567890])(
      'marks only the first event in a session as sessionStart - manually set session id %s',
      (manualSessionId) => {
        user.startManualSession(manualSessionId)
        const sessionId = user.sessionId()

        if (manualSessionId) {
          expect(sessionId).toEqual(manualSessionId)
        } else {
          expect(sessionId).toEqual(expect.any(Number))
        }

        const event1 = factory.track('foo')
        expect(event1.context?.sessionStart).toEqual(true)
        expect(event1.context?.sessionId).toEqual(sessionId)

        const event2 = factory.track('bar')
        expect(event2.context?.sessionStart).not.toBeDefined()
        expect(event2.context?.sessionId).toEqual(sessionId)
      }
    )

    it('enriches events with a session object when opted in', () => {
      user = new User({ sessions: { enrich: true } })
      factory = new EventFactory(user)

      const timestamp = new Date('2026-11-20T12:00:00.000Z')
      const event1 = factory.track('First event', {}, { timestamp })
      const event2 = factory.track('Second event')

      expect(event1.context?.session).toEqual({
        sessionId: event1.context?.sessionId,
        sessionStart: true,
        sessionIndex: 0,
        eventIndex: 0,
        previousSessionId: null,
        firstEventId: event1.messageId,
        firstEventTimestamp: timestamp.toISOString(),
      })

      expect(event2.context?.session).toEqual({
        sessionId: event1.context?.sessionId,
        sessionIndex: 0,
        eventIndex: 1,
        previousSessionId: null,
        firstEventId: event1.messageId,
        firstEventTimestamp: timestamp.toISOString(),
      })
    })

    it.each([
      '2026-11-20T12:00:00.000Z',
      '2026-11-20T07:00:00.123456-05:00',
      '2024-02-29T12:00:00+0530',
    ])(
      'preserves the first event timestamp %s across SDK instances',
      (timestamp) => {
        const options = { sessions: { enrich: true } }
        const original = new EventFactory(new User(options))
        const first = original.track('First event', {}, { timestamp })
        const next = new EventFactory(new User(options)).track('After reload')

        expect(first.context?.session).toMatchObject({
          eventIndex: 0,
          firstEventTimestamp: timestamp,
        })
        expect(next.context?.sessionId).toBe(first.context?.sessionId)
        expect(next.context?.session).toEqual({
          sessionId: first.context?.sessionId,
          sessionIndex: 0,
          eventIndex: 1,
          previousSessionId: null,
          firstEventId: first.messageId,
          firstEventTimestamp: timestamp,
        })
      }
    )

    it('keeps session metadata in memory when persistence is disabled', () => {
      const options = { persist: false, sessions: { enrich: true } }
      user = new User(options)
      factory = new EventFactory(user)
      const cookies = new CookieStorage()

      const first = factory.track('First event')
      const second = factory.track('Second event')
      const sessionId = first.context?.sessionId
      expect(second.context?.session).toMatchObject({
        sessionId,
        eventIndex: 1,
        firstEventId: first.messageId,
      })
      expect(localStorage.getItem('htjs_sesh')).toBeNull()
      expect(cookies.get('htjs_sesh')).toBeNull()

      user.reset()
      expect(user.sessionId()).toBeNull()
      expect(localStorage.getItem(historyKey)).toBeNull()
      expect(cookies.get(historyKey)).toBeNull()

      const next = factory.track('After reset')
      expect(next.context?.session).toMatchObject({
        previousSessionId: sessionId,
        sessionIndex: 1,
        eventIndex: 0,
      })

      const fresh = new EventFactory(new User(options)).track('New instance')
      expect(fresh.context?.session).toMatchObject({
        previousSessionId: null,
        sessionIndex: 0,
        eventIndex: 0,
      })
    })

    it.each([undefined, false, true])(
      'only tracks enrichment for opted-in events when the session starts with enrich set to %s',
      (enrich) => {
        const optedIn = { sessions: { enrich: true } }
        const original = new EventFactory(
          new User(enrich === undefined ? undefined : { sessions: { enrich } })
        )
        const timestamp = '2026-11-20T12:00:00.000Z'
        const first = original.track('First event', {}, { timestamp })
        const stored = JSON.parse(localStorage.getItem('htjs_sesh') ?? '{}')
        expect(stored.enrichment !== undefined).toBe(Boolean(enrich))
        const second = new EventFactory(new User()).track('Second event')
        const third = new EventFactory(new User(optedIn)).track(
          'Opted-in event'
        )

        expect(second.context?.sessionId).toBe(first.context?.sessionId)
        expect(second.context?.session).toBeUndefined()
        expect(third.context?.sessionId).toBe(first.context?.sessionId)
        if (enrich) {
          expect(first.context?.session?.eventIndex).toBe(0)
          expect(third.context?.session).toMatchObject({
            eventIndex: 1,
            firstEventId: first.messageId,
            firstEventTimestamp: timestamp,
          })
        } else {
          expect(first.context?.session).toBeUndefined()
          expect(third.context?.session).toBeUndefined()
        }
      }
    )

    it.each([
      undefined,
      new Date(NaN),
      'not-a-date',
      '2026-11-20T12:00:00.000',
      '2026-11-20',
      '2026-02-30T12:00:00Z',
      '2026-11-20T12:00:00+25:00',
    ])(
      'keeps session context flat with a first event timestamp of %s',
      (timestamp) => {
        const original = new EventFactory(
          new User({ sessions: { enrich: true } })
        )
        const first = original.track('First event', {}, { timestamp })
        const optedIn = new EventFactory(
          new User({ sessions: { enrich: true } })
        )
        const next = optedIn.track('Next event')

        expect(first.context?.sessionId).toEqual(expect.any(Number))
        expect(first.context?.session).toBeUndefined()
        expect(next.context?.sessionId).toBe(first.context?.sessionId)
        expect(next.context?.session).toBeUndefined()
      }
    )

    it('preserves the session index across a session with an invalid first timestamp', () => {
      jest.useFakeTimers()
      try {
        const timeout = 10_000
        const options = { sessions: { autoTrack: true, enrich: true, timeout } }
        factory = new EventFactory(new User(options))

        const first = factory.track('Session A')
        expect(first.context?.session?.sessionIndex).toBe(0)

        jest.setSystemTime(Date.now() + timeout + 1)
        const flat = factory.track('Session B', {}, { timestamp: 'not-a-date' })
        expect(flat.context).toMatchObject({
          sessionId: Date.now(),
          sessionStart: true,
        })
        expect(flat.context?.session).toBeUndefined()

        jest.setSystemTime(Date.now() + timeout + 1)
        const next = new EventFactory(new User(options)).track('Session C')
        expect(next.context?.session).toMatchObject({
          sessionId: Date.now(),
          sessionIndex: 2,
          eventIndex: 0,
          previousSessionId: flat.context?.sessionId,
        })
      } finally {
        jest.useRealTimers()
      }
    })

    it.each([true, false])(
      'retains session history across reset only when enrichment is enabled (%s)',
      (enrich) => {
        jest.useFakeTimers().setSystemTime(new Date('2026-11-20T12:00:00.000Z'))
        try {
          user = new User({ sessions: { autoTrack: true, enrich } })
          factory = new EventFactory(user)
          const previousSessionId = Date.now()
          const beforeReset = factory.track('Before reset')
          expect(beforeReset.context?.sessionId).toBe(previousSessionId)
          if (enrich) {
            expect(beforeReset.context?.session?.sessionIndex).toBe(0)
          } else {
            expect(beforeReset.context?.session).toBeUndefined()
          }

          user.reset()
          expect(user.sessionId()).toBeNull()
          if (!enrich) {
            expect(localStorage.getItem(historyKey)).toBeNull()
            expect(new CookieStorage().get(historyKey)).toBeNull()
          }

          jest.setSystemTime(previousSessionId + 1)
          const optedIn = new EventFactory(
            new User({ sessions: { enrich: true } })
          )
          const afterReset = optedIn.track('After reset')
          const sessionId = Date.now()
          expect(afterReset.context).toMatchObject({
            sessionId,
            sessionStart: true,
          })
          expect(afterReset.context?.session).toEqual({
            sessionId,
            sessionStart: true,
            sessionIndex: enrich ? 1 : 0,
            eventIndex: 0,
            previousSessionId: enrich ? previousSessionId : null,
            firstEventId: afterReset.messageId,
            firstEventTimestamp: new Date(sessionId).toISOString(),
          })
        } finally {
          jest.useRealTimers()
        }
      }
    )

    it('consumes retained history when starting a manual session after reset', () => {
      user = new User({ sessions: { enrich: true } })
      factory = new EventFactory(user)
      const previous = factory.track('Before reset')
      user.reset()
      expect(user.sessionId()).toBeNull()
      expect(localStorage.getItem(historyKey)).not.toBeNull()

      const sessionId = 1234567890
      user.startManualSession(sessionId)
      expect(user.sessionId()).toBe(sessionId)
      const retainedHistory = localStorage.getItem(historyKey)

      const timestamp = '2026-11-20T12:00:00.000Z'
      const first = factory.track(
        'First manual event after reset',
        {},
        { timestamp }
      )
      expect({ session: first.context?.session, retainedHistory }).toEqual({
        session: {
          sessionId,
          sessionStart: true,
          sessionIndex: 1,
          eventIndex: 0,
          previousSessionId: previous.context?.sessionId,
          firstEventId: first.messageId,
          firstEventTimestamp: timestamp,
        },
        retainedHistory: null,
      })
    })

    it('enriches a manual session started after an automatic session', () => {
      user = new User({ sessions: { enrich: true } })
      factory = new EventFactory(user)

      const automatic = factory.track('Automatic session')
      const sessionId = 1234567890
      user.startManualSession(sessionId)
      expect(user.sessionId()).toBe(sessionId)

      const timestamp = '2026-11-20T12:00:00.000Z'
      const first = factory.track('First manual event', {}, { timestamp })
      const second = factory.track('Second manual event')
      const session = {
        sessionId,
        sessionIndex: 1,
        previousSessionId: automatic.context?.sessionId,
        firstEventId: first.messageId,
        firstEventTimestamp: timestamp,
      }

      expect(first.context).toMatchObject({ sessionId, sessionStart: true })
      expect(first.context?.session).toEqual({
        ...session,
        eventIndex: 0,
        sessionStart: true,
      })
      expect(second.context?.sessionStart).toBeUndefined()
      expect(second.context?.session).toEqual({ ...session, eventIndex: 1 })
    })

    it.each([true, false])(
      'preserves history after endSession with autoTrack set to %s',
      (autoTrack) => {
        user = new User({ sessions: { autoTrack, enrich: true } })
        factory = new EventFactory(user)

        const previousSessionId = 1234567890
        user.startManualSession(previousSessionId)
        const beforeEnd = factory.track('Before ending the manual session')
        expect(beforeEnd.context?.session).toMatchObject({
          sessionId: previousSessionId,
          sessionIndex: 0,
        })

        user.endManualSession()
        expect(user.sessionId()).toBeNull()

        const manualSessionId = 1234567891
        if (!autoTrack) {
          const untracked = factory.track('After end with autoTrack disabled')
          expect(untracked.context?.sessionId).toBeUndefined()
          expect(untracked.context?.session).toBeUndefined()
          expect(user.sessionId()).toBeNull()
          user.startManualSession(manualSessionId)
        }

        const next = factory.track('First event in the next session')
        expect(next.context?.sessionId).not.toBe(previousSessionId)
        expect(next.context?.session).toMatchObject({
          sessionId: autoTrack ? expect.any(Number) : manualSessionId,
          sessionStart: true,
          sessionIndex: 1,
          eventIndex: 0,
          previousSessionId,
          firstEventId: next.messageId,
        })
      }
    )

    it('keeps the preceding session when replacing a pending manual session', () => {
      user = new User({ sessions: { enrich: true } })
      factory = new EventFactory(user)

      const automatic = factory.track('Automatic session')
      user.startManualSession(1234567890)
      const sessionId = 1234567891
      user.startManualSession(sessionId)

      const manual = factory.track('First event in the replacement session')
      expect(manual.context?.session).toMatchObject({
        sessionId,
        sessionStart: true,
        sessionIndex: 1,
        eventIndex: 0,
        previousSessionId: automatic.context?.sessionId,
      })
    })

    it.each([false, true])(
      'keeps a manual session flat when its first event is opted out and startSession has enrich set to %s',
      (enrich) => {
        user = new User({ sessions: { autoTrack: false, enrich } })
        const sessionId = 1234567890
        user.startManualSession(sessionId)
        const pending = JSON.parse(localStorage.getItem('htjs_sesh') ?? '{}')
        expect(pending.pendingEnrichment !== undefined).toBe(enrich)

        const optedOut = new EventFactory(
          new User({ sessions: { autoTrack: false } })
        )
        const first = optedOut.track('First manual event')
        expect(first.context).toMatchObject({ sessionId, sessionStart: true })
        expect(first.context?.session).toBeUndefined()

        const stored = JSON.parse(localStorage.getItem('htjs_sesh') ?? '{}')
        expect(stored).not.toHaveProperty('pendingEnrichment')
        expect(stored).not.toHaveProperty('enrichment')

        const optedInUser = new User({
          sessions: { autoTrack: false, enrich: true },
        })
        const optedIn = new EventFactory(optedInUser)
        const second = optedIn.track('Second manual event')
        expect(second.context?.sessionId).toBe(sessionId)
        expect(second.context?.sessionStart).toBeUndefined()
        expect(second.context?.session).toBeUndefined()

        optedInUser.startManualSession(1234567891)
        const next = optedIn.track('First event in the next manual session')
        expect(next.context?.session).toMatchObject({
          sessionId: 1234567891,
          sessionStart: true,
          sessionIndex: 0,
          eventIndex: 0,
          previousSessionId: sessionId,
          firstEventId: next.messageId,
        })
      }
    )

    it.each([
      { autoTrack: false, enrich: true },
      { timeout: 10_000 },
      { timeout: 10_000, enrich: true },
    ])('does not start an automatic session with %j', (sessions) => {
      const event = new EventFactory(new User({ sessions })).track(
        'Without automatic tracking'
      )

      expect(event.context?.sessionId).toBeUndefined()
      expect(event.context?.sessionStart).toBeUndefined()
      expect(event.context?.session).toBeUndefined()
    })

    it('keeps a legacy manual session flat until an explicit session start', () => {
      jest.useFakeTimers()
      try {
        const legacyId = 1234567890
        localStorage.setItem(
          'htjs_sesh',
          JSON.stringify({
            id: legacyId,
            manualTrack: true,
            sessionStart: false,
          })
        )
        user = new User({ sessions: { autoTrack: false, enrich: true } })
        factory = new EventFactory(user)

        const active = factory.track('Legacy manual session')
        expect(active.context?.sessionId).toBe(legacyId)
        expect(active.context?.session).toBeUndefined()

        jest.setSystemTime(Date.now() + 60 * 60 * 1000)
        const idle = factory.track('Legacy manual session after inactivity')
        expect(idle.context?.sessionId).toBe(legacyId)
        expect(idle.context?.session).toBeUndefined()

        const sessionId = 1234567891
        user.startManualSession(sessionId)
        const next = factory.track('First event in the new manual session')
        expect(next.context?.session).toMatchObject({
          sessionId,
          sessionStart: true,
          sessionIndex: 0,
          eventIndex: 0,
          previousSessionId: legacyId,
          firstEventId: next.messageId,
        })
      } finally {
        jest.useRealTimers()
      }
    })

    it('starts enrichment at the next session boundary and links later sessions', () => {
      jest.useFakeTimers()
      try {
        const timeout = 30 * 60 * 1000
        const expiresAfter = timeout + 1
        const legacyId = Date.now()
        localStorage.setItem(
          'htjs_sesh',
          JSON.stringify({
            id: legacyId,
            autoTrack: true,
            timeout,
            expiresAt: legacyId + timeout,
            sessionStart: false,
          })
        )

        const optedIn = new EventFactory(
          new User({ sessions: { enrich: true } })
        )
        const active = optedIn.track('Still in the legacy session')
        expect(active.context?.sessionId).toBe(legacyId)
        expect(active.context?.session).toBeUndefined()

        jest.setSystemTime(Date.now() + expiresAfter)
        const first = optedIn.track('First enriched session')
        expect(first.context?.session).toMatchObject({
          sessionId: Date.now(),
          sessionStart: true,
          sessionIndex: 0,
          eventIndex: 0,
          previousSessionId: legacyId,
          firstEventId: first.messageId,
        })

        jest.setSystemTime(Date.now() + expiresAfter)
        const flat = new EventFactory(new User()).track('Flat rotation')
        expect(flat.context).toMatchObject({
          sessionId: Date.now(),
          sessionStart: true,
        })
        expect(flat.context?.session).toBeUndefined()

        const activeFlat = optedIn.track('Opt in during a flat session')
        expect(activeFlat.context?.sessionId).toBe(flat.context?.sessionId)
        expect(activeFlat.context?.session).toBeUndefined()

        jest.setSystemTime(Date.now() + expiresAfter)
        const next = optedIn.track('First event after the flat session expires')
        expect(next.context?.session).toMatchObject({
          sessionId: Date.now(),
          sessionStart: true,
          sessionIndex: 0,
          eventIndex: 0,
          previousSessionId: flat.context?.sessionId,
          firstEventId: next.messageId,
        })

        jest.setSystemTime(Date.now() + expiresAfter)
        const later = optedIn.track('First event after the next expiry')
        expect(later.context?.session).toMatchObject({
          sessionId: Date.now(),
          sessionStart: true,
          sessionIndex: 1,
          eventIndex: 0,
          previousSessionId: next.context?.sessionId,
          firstEventId: later.messageId,
        })
      } finally {
        jest.useRealTimers()
      }
    })
  })
})
