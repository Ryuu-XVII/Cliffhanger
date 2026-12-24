/** Past this a block is too thin to see, so blocks start standing for several episodes. */
const MAX_BLOCKS = 28;
/** With no known total, show recent ground and the next episode, and nothing beyond. */
export const OPEN_ENDED_BLOCKS = 12;

export interface LedgeShape {
  blocks: number;
  done: number;
  /** False once everything is watched, or when there is nothing to hang. */
  hasNext: boolean;
}

export function ledgeShape(progress: number, total: number | null): LedgeShape {
  const watched = Math.max(0, progress);
  if (!total || total <= 0) {
    const done = Math.min(watched, OPEN_ENDED_BLOCKS - 1);
    return { blocks: done + 1, done, hasNext: true };
  }
  if (watched >= total) {
    const blocks = Math.min(total, MAX_BLOCKS);
    return { blocks, done: blocks, hasNext: false };
  }
  if (total <= MAX_BLOCKS) return { blocks: total, done: watched, hasNext: true };
  // Scaled: never round up to "finished", and never hide the first episode watched.
  const scaled = Math.floor((watched / total) * MAX_BLOCKS);
  const done = Math.min(MAX_BLOCKS - 1, watched > 0 ? Math.max(1, scaled) : 0);
  return { blocks: MAX_BLOCKS, done, hasNext: true };
}
