/** Shared by the browser and the webhook service so both sign and verify the exact same text. */
export function buildAuthMessage(address: string, issuedAt: string): string {
  return `Duopay webhooks\nSign in to manage payment webhooks for ${address}.\nIssued at: ${issuedAt}`
}

export const AUTH_MAX_AGE_MS = 5 * 60 * 1000
