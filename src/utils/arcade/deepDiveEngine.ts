import { normalizeText } from '../matching.ts';
import { isCloseTextMatch } from './textFuzzy.ts';

export interface RareAnswerEntry {
  text: string;
  aliases?: string[];
  rank: number; // 1 = most common / shallowest, higher = deeper / rarer
}

export interface RarePrompt {
  id: string;
  prompt: string;
  category: string;
  answers: RareAnswerEntry[];
}

export type DeepDiveVariant = 'deep-dive' | 'crowd-pleaser';

export interface DeepDiveMatchResult {
  matched: boolean;
  entry: RareAnswerEntry | null;
  normalizedKey: string;
  depthMeters: number;
  points: number;
  maxRank: number;
  rarityTier: 'surface' | 'twilight' | 'midnight' | 'abyssal';
}

export function getMaxRank(prompt: RarePrompt): number {
  let max = 1;
  for (const ans of prompt.answers) {
    if (ans.rank > max) max = ans.rank;
  }
  return max;
}

export function scoreForAnswerRank(
  rank: number,
  maxRank: number,
  variant: DeepDiveVariant = 'deep-dive',
): { depthMeters: number; points: number; rarityTier: DeepDiveMatchResult['rarityTier'] } {
  const clampedMax = Math.max(2, maxRank);
  const ratio = Math.min(1, Math.max(0, (rank - 1) / (clampedMax - 1)));
  const depthMeters = Math.round(100 + ratio * 900);
  const points =
    variant === 'crowd-pleaser'
      ? Math.round(1000 - ratio * 900)
      : depthMeters;

  const rarityTier: DeepDiveMatchResult['rarityTier'] =
    depthMeters >= 820
      ? 'abyssal'
      : depthMeters >= 580
        ? 'midnight'
        : depthMeters >= 340
          ? 'twilight'
          : 'surface';

  return { depthMeters, points, rarityTier };
}

export function matchPromptAnswer(
  guessRaw: string,
  prompt: RarePrompt,
  variant: DeepDiveVariant = 'deep-dive',
): DeepDiveMatchResult {
  const normalizedGuess = normalizeText(guessRaw);
  const maxRank = getMaxRank(prompt);
  if (!normalizedGuess) {
    return {
      matched: false,
      entry: null,
      normalizedKey: '',
      depthMeters: 0,
      points: 0,
      maxRank,
      rarityTier: 'surface',
    };
  }

  // Pass 1: exact normalized match on canonical text or alias.
  let matchedEntry: RareAnswerEntry | null = null;
  for (const entry of prompt.answers) {
    const candidates = [entry.text, ...(entry.aliases ?? [])];
    if (candidates.some((cand) => normalizeText(cand) === normalizedGuess)) {
      matchedEntry = entry;
      break;
    }
  }

  // Pass 2: small-typo fuzzy tolerance.
  if (!matchedEntry) {
    for (const entry of prompt.answers) {
      const candidates = [entry.text, ...(entry.aliases ?? [])];
      if (candidates.some((cand) => isCloseTextMatch(normalizedGuess, cand))) {
        matchedEntry = entry;
        break;
      }
    }
  }

  if (!matchedEntry) {
    return {
      matched: false,
      entry: null,
      normalizedKey: normalizedGuess,
      depthMeters: 0,
      points: 0,
      maxRank,
      rarityTier: 'surface',
    };
  }

  const scored = scoreForAnswerRank(matchedEntry.rank, maxRank, variant);
  return {
    matched: true,
    entry: matchedEntry,
    normalizedKey: normalizeText(matchedEntry.text),
    depthMeters: scored.depthMeters,
    points: scored.points,
    maxRank,
    rarityTier: scored.rarityTier,
  };
}

export function getSortedRevealAnswers(
  prompt: RarePrompt,
  variant: DeepDiveVariant = 'deep-dive',
): Array<RareAnswerEntry & { depthMeters: number; points: number }> {
  const maxRank = getMaxRank(prompt);
  const mapped = prompt.answers.map((entry) => {
    const scored = scoreForAnswerRank(entry.rank, maxRank, variant);
    return {
      ...entry,
      depthMeters: scored.depthMeters,
      points: scored.points,
    };
  });
  return mapped.sort((a, b) =>
    variant === 'crowd-pleaser' ? a.rank - b.rank : b.rank - a.rank,
  );
}
