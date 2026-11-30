import { Timestamp } from '@ht-sdks/events-sdk-js-core'

export const timestampToISOString = (timestamp: Timestamp): string => {
  if (timestamp instanceof Date) {
    return timestamp.toISOString()
  }
  return timestamp
}
