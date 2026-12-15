/**
 * Small per-viewer layout preferences (divider ratio, sidebar width) in localStorage.
 * Convenience only: if storage is unavailable or the value is out of range, the
 * default is used and nothing breaks.
 */

/** Reads a number in [min, max], else `fallback`. */
export function loadNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(key)
    const v = raw === null ? NaN : Number(raw)
    return Number.isFinite(v) && v >= min && v <= max ? v : fallback
  } catch {
    return fallback
  }
}

/** Stores a number; failures are ignored (the value just isn't remembered). */
export function saveNumber(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    /* storage unavailable */
  }
}
