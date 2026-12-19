/**
 * Durable Idempotency-Key lifecycle helper & API-046 outcome recovery contract (§27, §29).
 *
 * Rules:
 *  - Mint one UUIDv4 key per distinct user submit intent.
 *  - Reuse the EXACT same key + payload when retrying after an ambiguous network/5xx outcome.
 *  - Mint a new key only when starting a new intentional submission (or after editing a
 *    payload that conflicted with 409).
 *  - A 404 from API-046 means no committed intent was found yet — NEVER treat 404 as proof
 *    that an original in-flight mutation cannot still commit.
 */

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Cryptographically random RFC 4122 v4 fallback using getRandomValues
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface IdempotentIntentState {
  readonly key: string;
  readonly payloadSignature: string;
}

export function stablePayloadSignature(payload: unknown): string {
  if (payload === null || typeof payload !== 'object') {
    return JSON.stringify(payload);
  }
  if (Array.isArray(payload)) {
    return `[${payload.map((item) => stablePayloadSignature(item)).join(',')}]`;
  }
  const entries = Object.entries(payload as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stablePayloadSignature(v)}`).join(',')}}`;
}

/**
 * Resolves the Idempotency-Key for a submission attempt.
 * Reuses the prior key iff the canonical payload signature is unchanged;
 * mints a fresh key when no prior attempt exists or the payload was intentionally edited.
 */
export function resolveIdempotentIntent(
  current: IdempotentIntentState | null,
  payload: unknown,
): IdempotentIntentState {
  const sig = stablePayloadSignature(payload);
  if (current && current.payloadSignature === sig) {
    return current;
  }
  return {
    key: generateIdempotencyKey(),
    payloadSignature: sig,
  };
}

export type OperationLookupResult =
  | {
      readonly status: 'COMPLETED';
      readonly operation: string;
      readonly key: string;
      readonly intentId: string;
      readonly resource: string;
      readonly resourceId: string;
      readonly completedAt: string;
    }
  | {
      /**
       * Explicitly NOT proof that an original mutation failed — an earlier request may still
       * be in flight or the caller may lack access to another actor's intent.
       */
      readonly status: 'NOT_COMMITTED_OR_UNKNOWN';
      readonly operation: string;
      readonly key: string;
    };
