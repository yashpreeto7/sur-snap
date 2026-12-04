import type { SaveOneDeckId, SaveOneVotesMap, SaveOneYearBucket } from '../types/saveOne.ts';
import { buildMusicYearBuckets } from '../utils/saveOneEngine.ts';
import { BUILTIN_PACK_IDS } from '../utils/packSelection.ts';
import { loadBuiltinPacksForIds } from './catalogClient.ts';

const deckCache = new Map<SaveOneDeckId, SaveOneYearBucket[]>();

export async function loadSaveOneDeck(deckId: SaveOneDeckId): Promise<SaveOneYearBucket[]> {
  const cached = deckCache.get(deckId);
  if (cached) return cached;

  let buckets: SaveOneYearBucket[];
  switch (deckId) {
    case 'games':
      buckets = (await import('./save-one/games.json')).default as SaveOneYearBucket[];
      break;
    case 'movies-global':
      buckets = (await import('./save-one/movies-global.json')).default as SaveOneYearBucket[];
      break;
    case 'movies-bollywood':
      buckets = (await import('./save-one/movies-bollywood.json')).default as SaveOneYearBucket[];
      break;
    case 'tv-shows':
      buckets = (await import('./save-one/tv-shows.json')).default as SaveOneYearBucket[];
      break;
    case 'anime':
      buckets = (await import('./save-one/anime.json')).default as SaveOneYearBucket[];
      break;
    case 'music-india': {
      const indianPacks = BUILTIN_PACK_IDS.filter((id) => id !== 'foreign-hits');
      const tracks = await loadBuiltinPacksForIds([...indianPacks]);
      buckets = buildMusicYearBuckets(tracks, 8);
      break;
    }
    case 'music-foreign': {
      const tracks = await loadBuiltinPacksForIds(['foreign-hits']);
      buckets = buildMusicYearBuckets(tracks, 8);
      break;
    }
    case 'music-all': {
      const tracks = await loadBuiltinPacksForIds([...BUILTIN_PACK_IDS]);
      buckets = buildMusicYearBuckets(tracks, 8);
      break;
    }
    default: {
      const exhaustive: never = deckId;
      throw new Error(`Unknown Save One deck: ${String(exhaustive)}`);
    }
  }

  deckCache.set(deckId, buckets);
  return buckets;
}

export async function fetchSaveOneVotes(
  deckId: SaveOneDeckId,
): Promise<{ countsByYear: SaveOneVotesMap; totalVotes: number }> {
  try {
    const res = await fetch(`/api/save-one/votes?deck=${encodeURIComponent(deckId)}`);
    if (!res.ok) return { countsByYear: {}, totalVotes: 0 };
    const data = (await res.json()) as { countsByYear?: SaveOneVotesMap; totalVotes?: number };
    return {
      countsByYear: data.countsByYear ?? {},
      totalVotes: data.totalVotes ?? 0,
    };
  } catch {
    return { countsByYear: {}, totalVotes: 0 };
  }
}

export async function submitSaveOneVote(
  deckId: SaveOneDeckId,
  year: number,
  optionId: string,
): Promise<{ yearCounts: Record<string, number>; totalYearVotes: number } | null> {
  try {
    const res = await fetch('/api/save-one/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deckId, year, optionId }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      yearCounts?: Record<string, number>;
      totalYearVotes?: number;
    };
    return {
      yearCounts: data.yearCounts ?? {},
      totalYearVotes: data.totalYearVotes ?? 0,
    };
  } catch {
    return null;
  }
}

