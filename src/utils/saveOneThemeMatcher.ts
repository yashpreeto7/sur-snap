export interface ITunesCandidateTrack {
  trackId: number;
  trackName: string;
  artistName: string;
  collectionName?: string;
  previewUrl?: string;
  releaseDate?: string;
}

const SPAM_AUDIO_RE =
  /\b(karaoke|8-bit|8 bit|chiptune|lofi|lo-fi|slowed|reverb|ringtone|music box|piano cover|guitar cover|tribute|cover band|parody|Workout|Instrumental Version|made famous by|in the style of)\b/i;

const OST_KEYWORDS_RE =
  /\b(soundtrack|motion picture|original score|theme|ost|opening|ending|tv series|television|video game)\b/i;

export function normalizeThemeMatchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(?:the|a|an)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getCoreWords(norm: string): string[] {
  return norm.split(' ').filter((w) => w.length >= 2);
}

/**
 * Verifies an iTunes track candidate genuinely belongs to the target media title
 * (matching soundtrack album or title + OST/theme keywords, rejecting covers/karaoke).
 */
export function isVerifiedMediaThemeMatch(
  itemTitle: string,
  itemYear: number,
  group: 'games' | 'movies' | 'tv' | 'music',
  candidate: ITunesCandidateTrack,
  options?: { isBollywood?: boolean },
): boolean {
  if (!candidate?.trackId || !candidate?.trackName) return false;
  const fullMeta = `${candidate.trackName} ${candidate.collectionName || ''} ${candidate.artistName || ''}`;
  if (SPAM_AUDIO_RE.test(fullMeta)) return false;

  if (candidate.releaseDate) {
    const hitYear = Number(String(candidate.releaseDate).slice(0, 4));
    if (Number.isFinite(hitYear) && hitYear > 1940 && hitYear < itemYear - 3) {
      return false;
    }
  }

  const normItem = normalizeThemeMatchText(itemTitle);
  if (normItem.length < 2) return false;

  const normAlbum = normalizeThemeMatchText(candidate.collectionName || '');
  const normTrack = normalizeThemeMatchText(candidate.trackName || '');

  // Strong album match (e.g., film soundtrack album matches the movie/game/show title)
  const itemWords = getCoreWords(normItem);
  const albumMatchesTitle =
    normAlbum.includes(normItem) ||
    (itemWords.length >= 2 && itemWords.every((w) => normAlbum.includes(w)));

  const trackMatchesTitle =
    normTrack.includes(normItem) ||
    (itemWords.length >= 2 && itemWords.every((w) => normTrack.includes(w)));

  if (options?.isBollywood || group === 'music') {
    return albumMatchesTitle || trackMatchesTitle;
  }

  if (albumMatchesTitle) {
    if (group === 'games' || group === 'tv') {
      return OST_KEYWORDS_RE.test(candidate.collectionName || '') || OST_KEYWORDS_RE.test(candidate.trackName) || normItem.length >= 6;
    }
    return true;
  }

  if (trackMatchesTitle && OST_KEYWORDS_RE.test(fullMeta)) {
    return true;
  }

  return false;
}

