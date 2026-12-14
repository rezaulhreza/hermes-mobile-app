/**
 * A host refuses a request whose params hold a key that its contract does not know: the answer is
 * `invalid_params` with the refused key paths in `data.fields`. A newer Hermes refuses
 * `inline_images` on `session.resume` this way, so the app sends that key only to a host that
 * takes it.
 */

/** The keys that the host refused, or none when the error is not such a refusal. */
export function refusedParams(error: unknown): string[] {
  const data = (error as { data?: { reason?: unknown; fields?: unknown } } | null)?.data

  if (data?.reason !== 'invalid_params' || !Array.isArray(data.fields)) {
    return []
  }

  return data.fields.filter((field): field is string => typeof field === 'string')
}

/**
 * The params without the refused keys, when every refused key is one that the request can do
 * without. Otherwise null: the refusal stays an error.
 */
export function withoutRefused(params: Record<string, unknown>, error: unknown, optional: readonly string[]): Record<string, unknown> | null {
  const refused = refusedParams(error)

  if (!refused.length || refused.some(key => !optional.includes(key))) {
    return null
  }

  return Object.fromEntries(Object.entries(params).filter(([key]) => !refused.includes(key)))
}
