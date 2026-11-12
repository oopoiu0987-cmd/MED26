export type Direction = -1 | 1;

/** Returns ids with the item at `index` swapped with its neighbour, or null if it cannot move. */
export function moveId(ids: string[], index: number, direction: Direction): string[] | null {
  const target = index + direction;
  if (index < 0 || index >= ids.length || target < 0 || target >= ids.length) return null;
  const next = [...ids];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
