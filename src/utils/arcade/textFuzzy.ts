import { normalizeText } from '../matching.ts';

/**
 * Computes Levenshtein edit distance between two normalized strings.
 */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const n = a.length;
  const m = b.length;
  if (n === 0) return m;
  if (m === 0) return n;

  const row = new Array<number>(m + 1);
  for (let j = 0; j <= m; j += 1) {
    row[j] = j;
  }

  for (let i = 1; i <= n; i += 1) {
    let prevDiag = row[0];
    row[0] = i;
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= m; j += 1) {
      const above = row[j];
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prevDiag + cost);
      prevDiag = above;
    }
  }
  return row[m];
}

/**
 * Checks whether two raw labels match closely enough to forgive minor typos.
 */
export function isCloseTextMatch(guessRaw: string, targetRaw: string): boolean {
  const guess = normalizeText(guessRaw);
  const target = normalizeText(targetRaw);
  if (!guess || !target) return false;
  if (guess === target) return true;

  const maxLen = Math.max(guess.length, target.length);
  const allowedDistance = maxLen >= 8 ? 2 : maxLen >= 5 ? 1 : 0;
  if (allowedDistance === 0) return false;

  return editDistance(guess, target) <= allowedDistance;
}

