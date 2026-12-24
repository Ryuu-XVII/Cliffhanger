/**
 * Joins pages of a list that can shift while it is being read: a title that
 * moves down a place between requests turns up on two pages.
 */
export function uniqueById<T extends { id: number }>(pages: Array<{ items: T[] }> | undefined): T[] {
  const byId = new Map<number, T>();
  for (const page of pages ?? []) for (const item of page.items) if (!byId.has(item.id)) byId.set(item.id, item);
  return [...byId.values()];
}
