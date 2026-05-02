/**
 * Result type for expected failures at API and provider boundaries.
 *
 * Throwing is reserved for programmer errors and invariant violations.
 * Domain outcomes the caller must handle (validation, authorization,
 * "not found", "budget exceeded") return `Result<T, E>` so the failure
 * shape is in the type signature, not hidden in the throw graph.
 */
export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

/** Construct a successful Result. */
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

/** Construct a failed Result. */
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

/** Type guard narrowing a Result to its successful branch. */
export const isOk = <T, E>(r: Result<T, E>): r is { readonly ok: true; readonly value: T } => r.ok;

/** Type guard narrowing a Result to its failed branch. */
export const isErr = <T, E>(r: Result<T, E>): r is { readonly ok: false; readonly error: E } =>
  !r.ok;

/**
 * Extract the value or throw the error. Use sparingly — the whole point
 * of Result is to make errors explicit. Use this only at the outermost
 * layer where you have a defensible default behavior on failure.
 */
export const unwrap = <T, E>(r: Result<T, E>): T => {
  if (r.ok) return r.value;
  throw r.error instanceof Error ? r.error : new Error(String(r.error));
};

/** Map the success branch, leaving the error branch untouched. */
export const mapOk = <T, U, E>(r: Result<T, E>, f: (value: T) => U): Result<U, E> =>
  r.ok ? ok(f(r.value)) : r;

/** Map the error branch, leaving the success branch untouched. */
export const mapErr = <T, E, F>(r: Result<T, E>, f: (error: E) => F): Result<T, F> =>
  r.ok ? r : err(f(r.error));
