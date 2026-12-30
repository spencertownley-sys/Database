const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Is `value` a well-formed UUID? Check this before comparing a URL or action
 * parameter with a uuid column: Postgres rejects a malformed one with an error
 * (22P02) instead of matching nothing, which would surface as a 500.
 */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}
