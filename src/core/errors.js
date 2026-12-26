/** Typed errors with a stable code + user-facing action — UI never string-matches messages. */

export const CODES = Object.freeze({
  E_ORT_LOAD_FAILED: 'E_ORT_LOAD_FAILED',
  E_ORT_SESSION_FAILED: 'E_ORT_SESSION_FAILED',
  E_SIZE_MISMATCH: 'E_SIZE_MISMATCH',
  E_CANCELLED: 'E_CANCELLED',
  E_INTERNAL: 'E_INTERNAL',
});

export class SMError extends Error {
  constructor(code, message, { action = null, cause = null, detail = null } = {}) {
    super(message);
    this.name = 'SMError';
    this.code = code;
    this.action = action;
    this.detail = detail;
    if (cause != null) this.cause = cause;
  }
}

/** Wrap an unknown thrown value as an SMError, preserving a real SMError as-is. */
export function asSMError(err, code, message, opts = {}) {
  if (err instanceof SMError) return err;
  return new SMError(code, message, { ...opts, cause: err });
}

/** Throw a cancellation error if the signal is aborted. */
export function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw new SMError(CODES.E_CANCELLED, 'Generation was cancelled.', { action: null });
  }
}
