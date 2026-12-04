export const ATTEMPT_DURATIONS = [0.1, 1, 3, 7, 15, 30] as const;
export const MAX_PREVIEW_SECONDS = 30;
export const HOOK_ANCHOR_SECONDS = 14;

export type SnippetOrigin = 'intro' | 'hook';

/**
 * Returns playback start offset (0s from start, or previous unlocked step
 * duration when checkpoint mode is active).
 */
export function getSnippetStartOffset(stepIdx: number, fromCheckpoint: boolean): number {
  if (!fromCheckpoint || stepIdx <= 0) return 0;
  return ATTEMPT_DURATIONS[Math.min(stepIdx - 1, ATTEMPT_DURATIONS.length - 1)] ?? 0;
}

/**
 * Computes exact audio start/end window supporting both Intro (0s) and
 * Hook/Chorus (~14s mid-track) playback, with optional Checkpoint continuation.
 */
export function getSnippetPlaybackWindow(
  stepIdx: number,
  fromCheckpoint: boolean,
  origin: SnippetOrigin = 'intro',
  bufferDurationSec = MAX_PREVIEW_SECONDS,
): { startSec: number; endSec: number; anchorSec: number; durationSec: number } {
  const safeIdx = Math.min(Math.max(0, stepIdx), ATTEMPT_DURATIONS.length - 1);
  const dur = ATTEMPT_DURATIONS[safeIdx] ?? MAX_PREVIEW_SECONDS;
  const prevDur = safeIdx > 0 ? ATTEMPT_DURATIONS[safeIdx - 1] ?? 0 : 0;

  if (origin === 'hook' && dur < MAX_PREVIEW_SECONDS - 1) {
    const anchorSec = Math.max(0, Math.min(HOOK_ANCHOR_SECONDS, Math.max(0, bufferDurationSec - 16)));
    const endSec = Math.min(bufferDurationSec, anchorSec + dur);
    const startSec = fromCheckpoint
      ? Math.min(Math.max(0, endSec - 0.08), anchorSec + prevDur)
      : anchorSec;
    return { startSec, endSec, anchorSec, durationSec: dur };
  }

  const endSec = Math.min(bufferDurationSec, dur);
  const startSec = fromCheckpoint
    ? Math.min(Math.max(0, endSec - 0.08), prevDur)
    : 0;
  return { startSec, endSec, anchorSec: 0, durationSec: dur };
}

export type CategoryId =
  | 'all-india'
  | 'old-is-gold'
  | 'bollywood-classics'
  | 'modern-bollywood'
  | 'desi-pop'
  | 'punjabi'
  | 'dhh-indie'
  | 'foreign-hits';

export interface CategoryMeta {
  id: CategoryId;
  name: string;
  shortTag: string;
  subtitle: string;
  tagline: string;
  accent: string;
}

export type AppMode =
  | 'home'
  | 'solo'
  | 'multiplayer'
  | 'timeline'
  | 'artist-snap'
  | 'scale-duel'
  | 'emoji-movies'
  | 'save-one';

export interface CatalogTrack {
  id: number;
  title: string;
  trackName: string;
  artistName: string;
  albumName: string;
  artworkUrl: string;
  category: Exclude<CategoryId, 'all-india'>;
  releaseYear?: number;
}

export type PlaylistSource = 'apple-music' | 'youtube' | 'spotify';

export interface CustomPlaylist {
  id: string;
  name: string;
  source: PlaylistSource;
  sourceUrl: string;
  tracks: CatalogTrack[];
  disabledIds?: number[];
  createdAt: number;
}

export interface SearchSuggestion {
  id: number;
  title: string;
  trackName: string;
  artistName: string;
  albumName: string;
  artworkUrl: string;
}

export type GuessStatus = 'correct' | 'artist-match' | 'wrong' | 'skipped';

export interface GuessEntry {
  attemptIndex: number;
  durationSec: number;
  status: GuessStatus;
  guessedTitle?: string;
  guessedArtist?: string;
}

export type RoundPhase = 'loading' | 'playing' | 'won' | 'lost' | 'error';

export interface SessionStats {
  played: number;
  won: number;
  streak: number;
  bestStreak: number;
  points: number;
}
