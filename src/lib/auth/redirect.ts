/**
 * Safe internal redirect sanitizer (§22).
 * Rejects external origins, protocol-relative paths, backslashes, control chars,
 * encoded traversal/scheme payloads, auth-loop destinations, and platform routes
 * from ordinary business sign-in redirects.
 */

const BLOCKED_AUTH_PREFIXES = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/platform',
] as const;

const DEFAULT_FALLBACK = '/business/select';

export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback: string = DEFAULT_FALLBACK,
): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return fallback;

  // Reject ASCII control characters, whitespace inside URL, or backslashes
  if (/[\x00-\x20\x7f\\]/.test(trimmed)) return fallback;

  // Must start with a single forward slash, never "//" or "/\"
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;

  // Reject encoded slashes, backslashes, null bytes, or scheme colons before query/hash
  let decoded: string;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return fallback;
  }
  if (/[\x00-\x1f\x7f\\]/.test(decoded) || decoded.startsWith('//')) return fallback;

  // Validate by parsing against a fixed synthetic origin and checking origin stays identical
  try {
    const base = 'https://khataflow.invalid';
    const parsed = new URL(trimmed, base);
    if (parsed.origin !== base) return fallback;
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) return fallback;
    const normalizedPath = parsed.pathname;
    for (const prefix of BLOCKED_AUTH_PREFIXES) {
      if (normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`)) {
        return fallback;
      }
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidTenantId(value: string | undefined | null): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}
