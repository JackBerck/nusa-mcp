/** Stable machine-readable error codes. Never leak stack traces or upstream bodies. */
export const ERROR_CODES = [
  'invalid_input',
  'not_found',
  'ambiguous',
  'upstream_unavailable',
  'upstream_schema_changed',
  'rate_limited',
  'requires_api_key',
  'provider_disabled',
  'circuit_open',
  'response_too_large',
  'host_not_allowed',
  'internal_error',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export class NusaError extends Error {
  readonly code: ErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(code: ErrorCode, message: string, opts: { retryAfterSeconds?: number } = {}) {
    super(message);
    this.name = 'NusaError';
    this.code = code;
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}

/** Convert anything thrown into a safe NusaError. */
export function toNusaError(err: unknown): NusaError {
  if (err instanceof NusaError) return err;
  return new NusaError('internal_error', 'Unexpected internal error.');
}
