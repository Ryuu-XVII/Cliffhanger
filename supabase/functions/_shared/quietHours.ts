function minutesOf(value: unknown): number | null {
  const match = typeof value === 'string' ? /^(\d{1,2}):(\d{1,2})$/.exec(value) : null;
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

/**
 * `quiet` is whatever the account stored, so any shape can arrive here. One that
 * threw would stop the run for every account, not just its owner. A malformed
 * or empty window means "no quiet hours", never "always quiet".
 */
export function isQuietHours(quiet: unknown, offset: number, atSeconds: number): boolean {
  if (!quiet || typeof quiet !== 'object') return false;
  const window = quiet as { start?: unknown; end?: unknown };
  const start = minutesOf(window.start);
  const end = minutesOf(window.end);
  if (start === null || end === null || start === end) return false;
  const local = new Date(atSeconds * 1000 + offset * 60_000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}
