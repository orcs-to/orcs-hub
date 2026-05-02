/**
 * Generic Result type per the orcs TypeScript style guide. Used at
 * command boundaries so callers handle business outcomes explicitly
 * instead of catching thrown errors.
 */
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });

export const err = <E>(error: E): { ok: false; error: E } => ({ ok: false, error });
