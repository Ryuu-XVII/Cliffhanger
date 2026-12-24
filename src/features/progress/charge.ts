/** Milliseconds until the next episode is added while charging: slow enough to stop on two, quick by ten. */
export function chargeDelay(count: number): number {
  return Math.max(85, Math.round(430 * 0.82 ** Math.max(0, count - 1)));
}
