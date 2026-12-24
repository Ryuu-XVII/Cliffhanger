/** Four rows, as in Figma. Longer series page through ranges of this many. */
export const PAGE = 28;

/** Zero-based page holding an episode. */
export function pageOf(episode: number, count: number): number {
  return Math.floor((Math.min(Math.max(1, episode), Math.max(1, count)) - 1) / PAGE);
}
