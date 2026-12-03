import type { RarePrompt } from '../utils/arcade/deepDiveEngine';
import type { ScaleDuelItem } from '../utils/arcade/scaleDuelEngine';
import type { ConnectionsPuzzle } from '../utils/arcade/connectionsEngine';
import type { EmojiMoviePuzzle } from '../utils/arcade/emojiMoviesEngine';

let rarePromptsCache: RarePrompt[] | null = null;
let scaleDuelCache: ScaleDuelItem[] | null = null;
let connectionsCache: ConnectionsPuzzle[] | null = null;
let emojiMoviesCache: EmojiMoviePuzzle[] | null = null;

export async function loadRarePrompts(): Promise<RarePrompt[]> {
  if (rarePromptsCache) {
    return rarePromptsCache;
  }
  const mod = await import('./arcade/rare-prompts.json');
  rarePromptsCache = mod.default as RarePrompt[];
  return rarePromptsCache;
}

export async function loadScaleDuelItems(): Promise<ScaleDuelItem[]> {
  if (scaleDuelCache) {
    return scaleDuelCache;
  }
  const mod = await import('./arcade/scale-duel.json');
  scaleDuelCache = mod.default as ScaleDuelItem[];
  return scaleDuelCache;
}

export async function loadConnectionsPuzzles(): Promise<ConnectionsPuzzle[]> {
  if (connectionsCache) {
    return connectionsCache;
  }
  const mod = await import('./arcade/connections-puzzles.json');
  connectionsCache = mod.default as ConnectionsPuzzle[];
  return connectionsCache;
}

export async function loadEmojiMovies(): Promise<EmojiMoviePuzzle[]> {
  if (emojiMoviesCache) {
    return emojiMoviesCache;
  }
  const mod = await import('./arcade/emoji-movies.json');
  emojiMoviesCache = mod.default as EmojiMoviePuzzle[];
  return emojiMoviesCache;
}
