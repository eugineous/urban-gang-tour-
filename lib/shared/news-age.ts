/** Use the original publication time. Edits and feed refreshes never reset age. */
export const CURRENT_NEWS_MS = 48 * 60 * 60 * 1000;

export function newsAge(value: unknown, now: number): 'current' | 'archive' | 'unpublished' {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  if (!Number.isFinite(at) || at > now) return 'unpublished';
  return now - at <= CURRENT_NEWS_MS ? 'current' : 'archive';
}
