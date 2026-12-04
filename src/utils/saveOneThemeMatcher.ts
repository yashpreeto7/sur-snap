export interface ITunesCandidateTrack {
  trackId: number;
  trackName: string;
  artistName: string;
  collectionName?: string;
  previewUrl?: string;
  releaseDate?: string;
}

const SPAM_AUDIO_RE =
  /\b(karaoke|8-bit|8 bit|chiptune|lofi|lo-fi|slowed|reverb|ringtone|music box|lullaby|workout|made famous by|in the style of|parody|tribute to)\b/i;

const OST_KEYWORDS_RE =
  /\b(soundtrack|motion picture|original score|original game|video game|theme|ost|opening|ending|tv series|television|main title|end credits)\b/i;

const GAME_OST_CONTEXT_RE =
  /\b(video\s*game|original\s*game|game\s*soundtrack|greatest\s*video\s*game|arcade|nintendo|bandai\s*namco|sega|capcom|konami|square\s*enix|atari|aperture\s*science|super\s*guitar\s*bros|martin\s*o['’]?\s*donnell|gustavo\s*santaolalla|c418|toby\s*fox|mick\s*gordon|koji\s*kondo|nobuo\s*uematsu|jeremy\s*soule|yoko\s*shimomura|bear\s*mccreary|akira\s*yamaoka|darren\s*korb|lena\s*raine|christopher\s*larkin|shoji\s*meguro|harry\s*gregson-williams|gamerip|vgm)\b/i;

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

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesExactTitleBoundary(normalizedHaystack: string, normalizedTitle: string): boolean {
  if (!normalizedHaystack || !normalizedTitle) return false;
  if (normalizedHaystack === normalizedTitle) return true;
  // Require the title phrase at start OR exact boundary (prevents "Rogue" matching "Rogue One" if we check trailing words)
  const startsPattern = new RegExp(
    `^${escapeRegExp(normalizedTitle)}(?:\\s+(?:original|motion|video|game|soundtrack|score|theme|ost|vol|part|pt|season|main|end|opening|ending|deluxe|collector|collectors|special|remaster|champ|edition|country|island|from|$))`,
    'i',
  );
  if (startsPattern.test(normalizedHaystack)) return true;

  // Allow 2+ multi-word titles inside collection/track cleanly at word boundaries
  if (normalizedTitle.split(' ').length >= 2) {
    const phrasePattern = new RegExp(`\\b${escapeRegExp(normalizedTitle)}\\b`, 'i');
    return phrasePattern.test(normalizedHaystack);
  }
  return false;
}

/**
 * Verifies an iTunes track candidate genuinely belongs to the target media title
 * using strict phrase boundaries and explicit soundtrack/game context.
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
  if (normItem.length < 3) return false;

  const normAlbum = normalizeThemeMatchText(candidate.collectionName || '');
  const normTrack = normalizeThemeMatchText(candidate.trackName || '');

  const albumHit = matchesExactTitleBoundary(normAlbum, normItem);
  const trackHit = matchesExactTitleBoundary(normTrack, normItem);

  if (options?.isBollywood || group === 'music') {
    return albumHit || trackHit;
  }

  if (group === 'games') {
    if (!albumHit && !trackHit) return false;
    // Reject obvious non-game franchise bleeds (Star Wars, Lord of the Rings, Social Network, etc.)
    if (/\b(motion picture|rogue one|lord of the rings|fellowship|social network|harry potter|avengers)\b/i.test(fullMeta)) {
      return false;
    }
    return GAME_OST_CONTEXT_RE.test(fullMeta);
  }

  if (group === 'tv') {
    return (albumHit || trackHit) && OST_KEYWORDS_RE.test(fullMeta);
  }

  // Global movies
  return albumHit && OST_KEYWORDS_RE.test(fullMeta);
}
