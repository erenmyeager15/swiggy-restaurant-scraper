export interface PushDataChargeResult {
  chargedCount: number;
  eventChargeLimitReached: boolean;
}

export function wasPushedRecordSaved(result: PushDataChargeResult, isPayPerEvent = false): boolean {
  if (typeof result?.eventChargeLimitReached !== 'boolean' || ![0, 1].includes(result.chargedCount)) {
    throw new Error('Unexpected acknowledgement for a single restaurant.');
  }
  if (result.chargedCount === 1) return true;
  if (result.eventChargeLimitReached) return false;
  if (isPayPerEvent) throw new Error('Apify did not confirm the restaurant charge.');
  return true;
}
