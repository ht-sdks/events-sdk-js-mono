import { Timestamp } from '@ht-sdks/events-sdk-js-core'

const zonedISOTimestamp =
  /^((?:[+-]\d{6}|\d{4})-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)$/

export const timestampToISOString = (
  timestamp: Timestamp | undefined
): string | undefined => {
  if (timestamp instanceof Date) {
    return timestamp.toJSON() ?? undefined
  }
  if (typeof timestamp !== 'string') return

  const date = zonedISOTimestamp.exec(timestamp)?.[1]
  // Date parsing can roll an invalid day into the next month.
  if (date && new Date(date).toJSON()?.startsWith(`${date}T`)) return timestamp
}
