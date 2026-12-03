import type { EmojiMoviePuzzle } from '../utils/arcade/emojiMoviesEngine';
import type { ScaleDuelItem } from '../utils/arcade/scaleDuelEngine';

export interface LiveScaleDataset {
  source: string;
  countryCount: number;
  fetchedAt: string;
  items: ScaleDuelItem[];
}

let worldScaleCache: LiveScaleDataset | null = null;
let emojiMoviesCache: EmojiMoviePuzzle[] | null = null;

export async function loadLiveWorldScaleData(): Promise<LiveScaleDataset> {
  if (worldScaleCache) {
    return worldScaleCache;
  }
  const res = await fetch('/api/arcade/world-scale');
  if (!res.ok) {
    throw new Error('Could not fetch live country facts from server.');
  }
  const data = (await res.json()) as LiveScaleDataset;
  if (!Array.isArray(data.items) || data.items.length < 2) {
    throw new Error('Received empty country dataset.');
  }
  worldScaleCache = data;
  return data;
}

export async function loadEmojiMovies(): Promise<EmojiMoviePuzzle[]> {
  if (emojiMoviesCache) {
    return emojiMoviesCache;
  }
  const mod = await import('./arcade/emoji-movies.json');
  emojiMoviesCache = mod.default as EmojiMoviePuzzle[];
  return emojiMoviesCache;
}
