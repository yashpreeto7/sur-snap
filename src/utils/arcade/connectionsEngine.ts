export type ConnectionsDifficulty = 1 | 2 | 3 | 4;

export interface ConnectionsGroup {
  category: string;
  difficulty: ConnectionsDifficulty;
  words: [string, string, string, string];
}

export interface ConnectionsPuzzle {
  id: string;
  title: string;
  difficulty: string;
  groups: [ConnectionsGroup, ConnectionsGroup, ConnectionsGroup, ConnectionsGroup];
}

export type ConnectionsGuessOutcome =
  | { outcome: 'invalid'; message: string }
  | { outcome: 'solved'; group: ConnectionsGroup }
  | { outcome: 'one-away' }
  | { outcome: 'miss' };

export function shuffleWords<T>(
  items: readonly T[],
  rng: () => number = Math.random,
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getUnsolvedWords(
  puzzle: ConnectionsPuzzle,
  solvedDifficulties: ReadonlySet<ConnectionsDifficulty>,
): string[] {
  const remaining: string[] = [];
  for (const group of puzzle.groups) {
    if (!solvedDifficulties.has(group.difficulty)) {
      remaining.push(...group.words);
    }
  }
  return remaining;
}

export function evaluateConnectionsGuess(
  puzzle: ConnectionsPuzzle,
  selectedWords: readonly string[],
  solvedDifficulties: ReadonlySet<ConnectionsDifficulty>,
): ConnectionsGuessOutcome {
  if (selectedWords.length !== 4) {
    return { outcome: 'invalid', message: 'Select 4 tiles first.' };
  }

  const selectionSet = new Set(selectedWords);
  if (selectionSet.size !== 4) {
    return { outcome: 'invalid', message: 'Duplicate tile selection.' };
  }

  let bestOverlap = 0;
  for (const group of puzzle.groups) {
    if (solvedDifficulties.has(group.difficulty)) continue;
    let overlap = 0;
    for (const word of group.words) {
      if (selectionSet.has(word)) {
        overlap += 1;
      }
    }
    if (overlap === 4) {
      return { outcome: 'solved', group };
    }
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
    }
  }

  if (bestOverlap === 3) {
    return { outcome: 'one-away' };
  }
  return { outcome: 'miss' };
}
