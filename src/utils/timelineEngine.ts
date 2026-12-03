import type { CatalogTrack } from '../types/game.ts';

export type TimelineTrack = CatalogTrack & { releaseYear: number };

export interface TimelinePlacementResult {
  correct: boolean;
  actualYear: number;
  placedSlotIndex: number;
  correctSlotIndex: number;
  nextTimeline: TimelineTrack[];
}

export function getTimelineEligibleTracks(
  tracks: readonly CatalogTrack[],
): TimelineTrack[] {
  return tracks.filter(
    (t): t is TimelineTrack =>
      typeof t.releaseYear === 'number' &&
      Number.isInteger(t.releaseYear) &&
      t.releaseYear >= 1940 &&
      t.releaseYear <= 2026,
  );
}

export function sortTimelineCards(cards: readonly TimelineTrack[]): TimelineTrack[] {
  return [...cards].sort((a, b) => a.releaseYear - b.releaseYear || a.id - b.id);
}

/**
 * Evaluates whether placing `mysteryTrack` at `slotIndex` between adjacent
 * chronologically sorted timeline cards is valid (inclusive of boundary years).
 */
export function evaluateTimelinePlacement(
  timeline: readonly TimelineTrack[],
  mysteryTrack: TimelineTrack,
  slotIndex: number,
): TimelinePlacementResult {
  const sorted = sortTimelineCards(timeline);
  const clampedSlot = Math.max(0, Math.min(sorted.length, slotIndex));
  const year = mysteryTrack.releaseYear;

  const lowerYear = clampedSlot > 0 ? sorted[clampedSlot - 1].releaseYear : -Infinity;
  const upperYear = clampedSlot < sorted.length ? sorted[clampedSlot].releaseYear : Infinity;
  const correct = lowerYear <= year && year <= upperYear;

  // Find canonical insertion slot for visual reveal feedback
  let correctSlotIndex = sorted.findIndex((card) => year < card.releaseYear);
  if (correctSlotIndex === -1) {
    correctSlotIndex = sorted.length;
  }

  const nextTimeline = correct ? sortTimelineCards([...sorted, mysteryTrack]) : sorted;

  return {
    correct,
    actualYear: year,
    placedSlotIndex: clampedSlot,
    correctSlotIndex: correct ? clampedSlot : correctSlotIndex,
    nextTimeline,
  };
}

export function describeTimelineSlotLabel(
  timeline: readonly TimelineTrack[],
  slotIndex: number,
): string {
  const sorted = sortTimelineCards(timeline);
  if (sorted.length === 0) return 'Place Here';
  if (slotIndex === 0) return `Before ${sorted[0].releaseYear}`;
  if (slotIndex >= sorted.length) return `After ${sorted[sorted.length - 1].releaseYear}`;
  const left = sorted[slotIndex - 1].releaseYear;
  const right = sorted[slotIndex].releaseYear;
  return left === right ? `${left}` : `${left} – ${right}`;
}

