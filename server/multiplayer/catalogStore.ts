import { readFileSync } from 'node:fs';
import type { CatalogTrack, SearchSuggestion } from '../../src/types/game.ts';
import {
  BUILTIN_PACK_IDS,
  isBuiltinPackId,
  normalizePackIds,
  type PackCategory,
} from '../../src/utils/packSelection.ts';

function loadPackJson<T>(relativePath: string): T {
  const fileUrl = new URL(relativePath, import.meta.url);
  return JSON.parse(readFileSync(fileUrl, 'utf8')) as T;
}

export const PACK_TRACKS: Record<PackCategory, CatalogTrack[]> = {
  'old-is-gold': loadPackJson<CatalogTrack[]>('../../src/data/packs/old-is-gold.json'),
  'bollywood-classics': loadPackJson<CatalogTrack[]>('../../src/data/packs/bollywood-classics.json'),
  'modern-bollywood': loadPackJson<CatalogTrack[]>('../../src/data/packs/modern-bollywood.json'),
  'desi-pop': loadPackJson<CatalogTrack[]>('../../src/data/packs/desi-pop.json'),
  punjabi: loadPackJson<CatalogTrack[]>('../../src/data/packs/punjabi.json'),
  'dhh-indie': loadPackJson<CatalogTrack[]>('../../src/data/packs/dhh-indie.json'),
  'foreign-hits': loadPackJson<CatalogTrack[]>('../../src/data/packs/foreign-hits.json'),
};

export const TRACK_CATALOG: CatalogTrack[] = BUILTIN_PACK_IDS.flatMap((id) => PACK_TRACKS[id]);

export const EXTRA_AUTOCOMPLETE_SONGS: SearchSuggestion[] = loadPackJson<SearchSuggestion[]>(
  '../../src/data/packs/extra-autocomplete.json',
);

export function getBuiltinTracksForPackIds(rawPackIds: string[] | string): CatalogTrack[] {
  const packIds = normalizePackIds(rawPackIds);
  if (packIds.includes('all-india')) {
    return TRACK_CATALOG;
  }

  const seenIds = new Set<number>();
  const combined: CatalogTrack[] = [];

  for (const id of packIds) {
    if (!isBuiltinPackId(id)) continue;
    for (const track of PACK_TRACKS[id]) {
      if (seenIds.has(track.id)) continue;
      seenIds.add(track.id);
      combined.push(track);
    }
  }

  return combined;
}
