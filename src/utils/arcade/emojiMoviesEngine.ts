import { normalizeText } from '../matching.ts';
import { isCloseTextMatch } from './textFuzzy.ts';

export interface EmojiMoviePuzzle {
  id: string;
  title: string;
  aliases: string[];
  emojis: string;
  year: number;
  hint: string;
  era: string;
}

export function evaluateEmojiMovieGuess(
  guessRaw: string,
  puzzle: EmojiMoviePuzzle,
): boolean {
  const normalizedGuess = normalizeText(guessRaw);
  if (!normalizedGuess) return false;

  const accepted = [puzzle.title, ...puzzle.aliases];
  if (accepted.some((item) => normalizeText(item) === normalizedGuess)) {
    return true;
  }
  return accepted.some((item) => isCloseTextMatch(normalizedGuess, item));
}

export function suggestEmojiMovies(
  queryRaw: string,
  catalog: readonly EmojiMoviePuzzle[],
  limit = 6,
): EmojiMoviePuzzle[] {
  const query = normalizeText(queryRaw);
  if (!query) return [];
  const scored: Array<{ movie: EmojiMoviePuzzle; rank: number }> = [];

  for (const movie of catalog) {
    const titleNorm = normalizeText(movie.title);
    const aliasNorms = movie.aliases.map((a) => normalizeText(a));
    if (titleNorm.startsWith(query) || aliasNorms.some((a) => a.startsWith(query))) {
      scored.push({ movie, rank: 0 });
    } else if (
      titleNorm.includes(query) ||
      aliasNorms.some((a) => a.includes(query))
    ) {
      scored.push({ movie, rank: 1 });
    }
  }

  return scored
    .sort((a, b) => a.rank - b.rank || a.movie.title.localeCompare(b.movie.title))
    .slice(0, limit)
    .map((item) => item.movie);
}

