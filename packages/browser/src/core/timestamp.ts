import { Timestamp } from '@ht-sdks/events-sdk-js-core'

export const timestampToISOString = (
  timestamp: Timestamp | undefined
): string | undefined => {
  if (timestamp instanceof Date) {
    return timestamp.toJSON() ?? undefined
  }
  return timestamp
}
