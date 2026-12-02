import { PriorityQueue } from '../../lib/priority-queue'
import { PersistedPriorityQueue } from '../../lib/priority-queue/persisted'
import { Context } from '../context'
import { AnyBrowserPlugin } from '../plugin'
import { CoreEventQueue } from '@ht-sdks/events-sdk-js-core'
import { isOffline } from '../connection'
import { isPageHiding } from '../../lib/on-page-change'

export class EventQueue extends CoreEventQueue<Context, AnyBrowserPlugin> {
  constructor(name: string)
  constructor(priorityQueue: PriorityQueue<Context>)
  constructor(nameOrQueue: string | PriorityQueue<Context>) {
    super(
      typeof nameOrQueue === 'string'
        ? new PersistedPriorityQueue(4, nameOrQueue)
        : nameOrQueue
    )
  }

  protected shouldDeferDelivery(): boolean {
    return !isPageHiding()
  }

  dispatch(ctx: Context): Promise<Context> {
    return isPageHiding() ? this.dispatchSingle(ctx) : super.dispatch(ctx)
  }

  async flush(): Promise<Context[]> {
    if (isOffline()) return []
    return await super.flush()
  }
}
