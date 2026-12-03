import type { CatalogTrack, CustomPlaylist, PlaylistSource } from '../types/game.ts';

export interface PackBackupPayload {
  version: 1;
  exportedAt: number;
  name: string;
  source: PlaylistSource;
  sourceUrl: string;
  tracks: CatalogTrack[];
  disabledIds?: number[];
}

export function serializePackBackup(pack: CustomPlaylist): string {
  const payload: PackBackupPayload = {
    version: 1,
    exportedAt: Date.now(),
    name: pack.name,
    source: pack.source,
    sourceUrl: pack.sourceUrl,
    tracks: pack.tracks,
    disabledIds: pack.disabledIds ?? [],
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadPackBackup(pack: CustomPlaylist): void {
  const json = serializePackBackup(pack);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const slug =
    pack.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'sursnap-pack';

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${slug}.sursnap.json`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function normalizeSource(raw: unknown): PlaylistSource {
  if (raw === 'apple-music' || raw === 'spotify' || raw === 'youtube') return raw;
  return 'youtube';
}

export function parsePackBackupJson(
  rawText: string,
  overrideName?: string,
): CustomPlaylist {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file must contain a pack object.');
  }

  const obj = parsed as Partial<PackBackupPayload>;
  if (!Array.isArray(obj.tracks) || obj.tracks.length === 0) {
    throw new Error('This pack backup contains no tracks.');
  }

  const sanitizedTracks: CatalogTrack[] = [];
  for (let i = 0; i < obj.tracks.length; i += 1) {
    const item = obj.tracks[i] as Partial<CatalogTrack> | null;
    if (!item || typeof item !== 'object') continue;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const trackName =
      typeof item.trackName === 'string' && item.trackName.trim()
        ? item.trackName.trim()
        : title;
    const artistName = typeof item.artistName === 'string' ? item.artistName.trim() : '';
    if (!title || !artistName) continue;

    sanitizedTracks.push({
      id: typeof item.id === 'number' && Number.isFinite(item.id) ? item.id : -1 - i,
      title,
      trackName,
      artistName,
      albumName: typeof item.albumName === 'string' ? item.albumName : '',
      artworkUrl: typeof item.artworkUrl === 'string' ? item.artworkUrl : '',
      category: 'modern-bollywood',
    });
  }

  if (sanitizedTracks.length === 0) {
    throw new Error('No valid tracks were found in that backup file.');
  }

  const validIds = new Set(sanitizedTracks.map((t) => t.id));
  const disabledIds = Array.isArray(obj.disabledIds)
    ? obj.disabledIds.filter((id): id is number => typeof id === 'number' && validIds.has(id))
    : [];

  const finalName =
    overrideName?.trim() ||
    (typeof obj.name === 'string' && obj.name.trim()) ||
    'Restored Pack';

  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: finalName.slice(0, 80),
    source: normalizeSource(obj.source),
    sourceUrl: typeof obj.sourceUrl === 'string' ? obj.sourceUrl : '',
    tracks: sanitizedTracks,
    disabledIds: disabledIds.length > 0 ? disabledIds : undefined,
    createdAt: Date.now(),
  };
}

