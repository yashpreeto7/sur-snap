export type ScaleDeckId = 'all' | 'cricket' | 'landmarks' | 'cities' | 'cinema';

export interface ScaleDuelItem {
  id: string;
  label: string;
  subtitle: string;
  deck: Exclude<ScaleDeckId, 'all'>;
  metricId: string;
  unit: string;
  value: number;
}

export interface ScalePair {
  anchor: ScaleDuelItem;
  challenger: ScaleDuelItem;
}

export function filterScaleItems(
  items: ScaleDuelItem[],
  deck: ScaleDeckId,
): ScaleDuelItem[] {
  if (deck === 'all') return items;
  return items.filter((item) => item.deck === deck);
}

/**
 * Picks a fresh pair of items that share the exact same metricId & unit.
 */
export function createInitialScalePair(
  items: ScaleDuelItem[],
  deck: ScaleDeckId,
  rng: () => number = Math.random,
): ScalePair | null {
  const pool = filterScaleItems(items, deck);
  if (pool.length < 2) return null;

  const anchor = pool[Math.floor(rng() * pool.length)];
  const challenger = pickNextScaleChallenger(pool, anchor, [anchor.id], rng);
  if (!challenger) return null;
  return { anchor, challenger };
}

/**
 * Picks the next challenger sharing the same metricId as the current anchor.
 */
export function pickNextScaleChallenger(
  items: ScaleDuelItem[],
  anchor: ScaleDuelItem,
  usedIds: Iterable<string>,
  rng: () => number = Math.random,
): ScaleDuelItem | null {
  const used = new Set(usedIds);
  const sameMetric = items.filter(
    (item) => item.metricId === anchor.metricId && item.id !== anchor.id,
  );
  if (sameMetric.length === 0) return null;

  const unseenDifferentValue = sameMetric.filter(
    (item) => !used.has(item.id) && item.value !== anchor.value,
  );
  const unseenAny = sameMetric.filter((item) => !used.has(item.id));
  const candidates =
    unseenDifferentValue.length > 0
      ? unseenDifferentValue
      : unseenAny.length > 0
        ? unseenAny
        : sameMetric;

  return candidates[Math.floor(rng() * candidates.length)];
}

export function resolveScaleGuess(
  anchor: ScaleDuelItem,
  challenger: ScaleDuelItem,
  choice: 'higher' | 'lower',
): { isCorrect: boolean; isTie: boolean } {
  if (challenger.value === anchor.value) {
    return { isCorrect: true, isTie: true };
  }
  const isCorrect =
    choice === 'higher'
      ? challenger.value > anchor.value
      : challenger.value < anchor.value;
  return { isCorrect, isTie: false };
}

export function formatMetricValue(value: number, unit: string): string {
  const formatted = Number.isInteger(value)
    ? value.toLocaleString('en-IN')
    : value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return `${formatted} ${unit}`.trim();
}
