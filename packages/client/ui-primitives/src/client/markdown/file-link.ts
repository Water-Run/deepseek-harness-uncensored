/** Classify Markdown destinations for preview, navigation and quote serialization. */

const NONPORTABLE_PROTOCOLS = new Set(['javascript:', 'vbscript:', 'data:', 'blob:'])

/**
 * Parse a destination without resolving it against the current page.
 * @param value - original or rendered URL.
 * @returns the absolute URL, or undefined for relative and malformed destinations.
 */
export function absoluteMarkdownUrl(value: string): URL | undefined {
  try {
    return new URL(value)
  } catch (_error) {
    // A relative path or malformed destination has no absolute URL.
    return undefined
  }
}

/**
 * Exclude scripts, embedded payloads and per-window object URLs from links and quotes.
 * @param url - parsed absolute destination.
 * @returns whether its protocol is eligible for a Markdown link.
 */
export function allowsMarkdownLink(url: URL): boolean {
  return !NONPORTABLE_PROTOCOLS.has(url.protocol)
}

/**
 * Recognize a relative, rooted, or absolute Windows path before URL parsing.
 * @param value - A decoded or URI-normalized destination.
 * @returns Whether a filesystem prefix makes the destination unambiguous.
 */
export function isExplicitFilePath(value: string): boolean {
  return /^(?:[\\/]|\.{1,2}[\\/]|[a-z]:[\\/])/i.test(value)
}

/**
 * Decode a file destination with a fragment, line range, or line/column suffix.
 * Explicit relative, slash/backslash-rooted, and Windows drive paths take
 * precedence over URLs. Other parseable absolute URLs are not file links.
 * Fragments take precedence over colon suffixes; invalid locations open the
 * file without selecting a line. Columns are consumed but not selected.
 * Percent-encode literal `?`, `#`, and numeric colon suffixes in filenames.
 * @param value - Parsed Markdown link destination.
 * @returns A local path and optional first line, or undefined for URLs,
 * fragment-only links, queries, malformed escapes, or control characters.
 */
export function parseFileLink(value: string): { path: string; line?: number } | undefined {
  const hash = value.indexOf('#')
  const destination = hash < 0 ? value : value.slice(0, hash)
  if (destination.includes('?')) return undefined
  let path: string
  try {
    path = decodeURIComponent(destination)
  } catch (_error) {
    // Malformed percent escapes cannot identify a file unambiguously.
    return undefined
  }
  if (path.length === 0 || /[\u0000-\u001f\u007f]/.test(path)) return undefined
  if (!isExplicitFilePath(path) && URL.canParse(path)) return undefined
  const suffix = hash < 0 ? /:(\d+)(?::\d+|-(\d+))?$/.exec(destination) : null
  if (suffix !== null) path = path.slice(0, -suffix[0].length)
  if (path.length === 0) return undefined
  const match = suffix ?? (hash < 0 ? null : /^L(\d+)(?:-L(\d+))?$/.exec(value.slice(hash + 1)))
  if (match === null) return { path }
  const line = Number(match[1])
  const end = match[2] === undefined ? line : Number(match[2])
  if (!Number.isSafeInteger(line) || !Number.isSafeInteger(end) || line < 1 || end < line) return { path }
  return { path, line }
}
