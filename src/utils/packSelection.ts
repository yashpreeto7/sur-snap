import type { CategoryId, CategoryMeta, CustomPlaylist } from '../types/game.ts';
import type { RoomTrackInput } from '../types/multiplayer.ts';
import { dedupeTracksByTitleAndArtist } from './matching.ts';

export type PackCategory = Exclude<CategoryId, 'all-india'>;

export const BUILTIN_PACK_IDS: readonly PackCategory[] = [
  'old-is-gold',
  'bollywood-classics',
  'modern-bollywood',
  'desi-pop',
  'punjabi',
  'dhh-indie',
  'foreign-hits',
];

const BUILTIN_PACK_SET = new Set<string>(BUILTIN_PACK_IDS);

export function isBuiltinPackId(id: string): id is PackCategory {
  return BUILTIN_PACK_SET.has(id);
}

/**
 * Normalizes an arbitrary pack ID selection into a non-empty, deduplicated list.
 * Selecting 'all-india' expands cleanly to ['all-india'] unless specific packs are chosen.
 */
export function normalizePackIds(
  rawIds: string[] | string | undefined | null,
  fallbackId = 'all-india',
): string[] {
  const arr = Array.isArray(rawIds)
    ? rawIds
    : typeof rawIds === 'string' && rawIds.trim().length > 0
      ? rawIds.split(',').map((s) => s.trim())
      : [];

  const seen = new Set<string>();
  const specific: string[] = [];
  let hasAllIndia = false;

  for (const id of arr) {
    const trimmed = id.trim();
    if (!trimmed) continue;
    if (trimmed === 'all-india') {
      hasAllIndia = true;
      continue;
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      specific.push(trimmed);
    }
  }

  if (specific.length > 0) return specific;
  if (hasAllIndia) return ['all-india'];
  return [fallbackId];
}

/**
 * Returns a deterministic cache/queue key for a pack selection.
 */
export function serializePackSelectionKey(packIds: string[]): string {
  return [...normalizePackIds(packIds)].sort().join('+');
}

/**
 * Toggles a pack ID inside a multi-select pack list, enforcing sane 'all-india'
 * vs specific-pack mutual exclusion and keeping at least one pack active.
 */
export function togglePackInSelection(
  currentPackIds: string[],
  toggledId: string,
): string[] {
  if (toggledId === 'all-india') {
    return ['all-india'];
  }

  const clean = normalizePackIds(currentPackIds).filter((id) => id !== 'all-india');
  const exists = clean.includes(toggledId);

  if (exists) {
    const remaining = clean.filter((id) => id !== toggledId);
    return remaining.length > 0 ? remaining : ['all-india'];
  }

  return [...clean, toggledId];
}

/**
 * Builds a concise human-readable label for single or mixed pack selections.
 */
export function formatPackSelectionName(
  rawPackIds: string[],
  categories: readonly CategoryMeta[],
  customPlaylists: readonly CustomPlaylist[] = [],
  maxInlineNames = 2,
): string {
  const packIds = normalizePackIds(rawPackIds);
  const nameMap = new Map<string, string>();
  for (const cat of categories) {
    nameMap.set(cat.id, cat.name);
  }
  for (const pl of customPlaylists) {
    const shortRoomId = pl.id.startsWith('custom:') ? pl.id : `custom:${pl.id}`;
    nameMap.set(pl.id, pl.name);
    nameMap.set(shortRoomId, pl.name);
  }

  const names = packIds.map((id) => nameMap.get(id) ?? id);
  if (names.length <= maxInlineNames) {
    return names.join(' + ');
  }
  const head = names.slice(0, maxInlineNames).join(' + ');
  return `${head} +${names.length - maxInlineNames} more`;
}

/**
 * Collects active, deduplicated custom tracks across all custom playlists included
 * in `packIds` for multiplayer room creation/updates. Returns `undefined` when no
 * custom playlist is selected.
 */
export function collectRoomCustomTracks(
  rawPackIds: string[],
  customPlaylists: readonly CustomPlaylist[],
  maxTracks = 1500,
): RoomTrackInput[] | undefined {
  const packIds = normalizePackIds(rawPackIds);
  const customIds = packIds.filter((id) => id.startsWith('custom:'));
  if (customIds.length === 0) return undefined;

  let mergedTracks = [] as CustomPlaylist['tracks'];
  for (const cid of customIds) {
    const playlist = customPlaylists.find(
      (pl) => pl.id === cid || `custom:${pl.id}` === cid,
    );
    if (!playlist) continue;
    const disabled = new Set(playlist.disabledIds ?? []);
    const active = playlist.tracks.filter((t) => !disabled.has(t.id));
    const pool = active.length > 0 ? active : playlist.tracks;
    mergedTracks = dedupeTracksByTitleAndArtist(mergedTracks, pool).combined;
  }

  return mergedTracks.slice(0, maxTracks).map((t) => ({
    id: t.id,
    title: t.title,
    trackName: t.trackName,
    artistName: t.artistName,
    albumName: t.albumName,
    artworkUrl: t.artworkUrl,
  }));
}
