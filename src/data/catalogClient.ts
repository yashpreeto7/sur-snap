import type { CatalogTrack, SearchSuggestion } from '../types/game.ts';
import {
  BUILTIN_PACK_IDS,
  isBuiltinPackId,
  normalizePackIds,
  type PackCategory,
} from '../utils/packSelection.ts';

const packCache = new Map<PackCategory, CatalogTrack[]>();
const packInflight = new Map<PackCategory, Promise<CatalogTrack[]>>();
let extrasCache: SearchSuggestion[] | null = null;
let extrasInflight: Promise<SearchSuggestion[]> | null = null;

async function importPackModule(cat: PackCategory): Promise<CatalogTrack[]> {
  switch (cat) {
    case 'old-is-gold':
      return (await import('./packs/old-is-gold.json')).default as CatalogTrack[];
    case 'bollywood-classics':
      return (await import('./packs/bollywood-classics.json')).default as CatalogTrack[];
    case 'modern-bollywood':
      return (await import('./packs/modern-bollywood.json')).default as CatalogTrack[];
    case 'desi-pop':
      return (await import('./packs/desi-pop.json')).default as CatalogTrack[];
    case 'punjabi':
      return (await import('./packs/punjabi.json')).default as CatalogTrack[];
    case 'dhh-indie':
      return (await import('./packs/dhh-indie.json')).default as CatalogTrack[];
    case 'foreign-hits':
      return (await import('./packs/foreign-hits.json')).default as CatalogTrack[];
    default: {
      const exhaustive: never = cat;
      throw new Error(`Unknown pack category: ${String(exhaustive)}`);
    }
  }
}

export async function loadCategoryPack(cat: PackCategory): Promise<CatalogTrack[]> {
  const cached = packCache.get(cat);
  if (cached) return cached;

  const existing = packInflight.get(cat);
  if (existing) return existing;

  const promise = importPackModule(cat)
    .then((tracks) => {
      packCache.set(cat, tracks);
      packInflight.delete(cat);
      return tracks;
    })
    .catch((err) => {
      packInflight.delete(cat);
      throw err;
    });

  packInflight.set(cat, promise);
  return promise;
}

export async function loadExtraAutocompleteSongs(): Promise<SearchSuggestion[]> {
  if (extrasCache) return extrasCache;
  if (extrasInflight) return extrasInflight;

  extrasInflight = import('./packs/extra-autocomplete.json')
    .then((mod) => {
      const items = mod.default as SearchSuggestion[];
      extrasCache = items;
      extrasInflight = null;
      return items;
    })
    .catch((err) => {
      extrasInflight = null;
      throw err;
    });

  return extrasInflight;
}

export async function loadBuiltinPacksForIds(rawPackIds: string[] | string): Promise<CatalogTrack[]> {
  const packIds = normalizePackIds(rawPackIds);
  const targets: PackCategory[] = packIds.includes('all-india')
    ? [...BUILTIN_PACK_IDS]
    : packIds.filter((id): id is PackCategory => isBuiltinPackId(id));

  if (targets.length === 0) return [];

  const lists = await Promise.all(targets.map((cat) => loadCategoryPack(cat)));
  const seen = new Set<number>();
  const combined: CatalogTrack[] = [];

  for (const list of lists) {
    for (const track of list) {
      if (seen.has(track.id)) continue;
      seen.add(track.id);
      combined.push(track);
    }
  }

  return combined;
}

export async function loadAllCatalogTracks(): Promise<CatalogTrack[]> {
  return loadBuiltinPacksForIds(['all-india']);
}

export function getCachedCatalogTracks(): CatalogTrack[] {
  const seen = new Set<number>();
  const combined: CatalogTrack[] = [];
  for (const id of BUILTIN_PACK_IDS) {
    const list = packCache.get(id);
    if (!list) continue;
    for (const track of list) {
      if (seen.has(track.id)) continue;
      seen.add(track.id);
      combined.push(track);
    }
  }
  return combined;
}

export function scheduleIdleCatalogPreload(onLoaded?: (tracks: CatalogTrack[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let cancelled = false;
  const run = () => {
    void loadAllCatalogTracks().then((tracks) => {
      if (!cancelled) onLoaded?.(tracks);
    });
  };

  if ('requestIdleCallback' in window && typeof window.requestIdleCallback === 'function') {
    const idleId = window.requestIdleCallback(run, { timeout: 2500 });
    return () => {
      cancelled = true;
      window.cancelIdleCallback?.(idleId);
    };
  }

  const timerId = window.setTimeout(run, 1200);
  return () => {
    cancelled = true;
    window.clearTimeout(timerId);
  };
}
