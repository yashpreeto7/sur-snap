import type { CatalogTrack } from '../types/game.ts';
import type {
  DeathmatchMatch,
  SaveOneDeckMeta,
  SaveOneItem,
  SaveOneOptionShare,
  SaveOneSpanId,
  SaveOneYearBucket,
} from '../types/saveOne.ts';

export const SAVE_ONE_DECKS: SaveOneDeckMeta[] = [
  {
    id: 'games',
    label: 'Video Games',
    tag: '1980-2025',
    group: 'games',
    description: 'Save one iconic video game per year from retro arcades to modern GOTY winners.',
    aspect: 'portrait',
  },
  {
    id: 'movies-global',
    label: 'Movies (Global)',
    tag: 'World Cinema',
    group: 'movies',
    description: 'Save one blockbuster or acclaimed film each year from Hollywood and world cinema.',
    aspect: 'portrait',
  },
  {
    id: 'movies-bollywood',
    label: 'Movies (Bollywood)',
    tag: 'Hindi Cinema',
    group: 'movies',
    description: 'Save one landmark Hindi movie each year across golden classics and modern hits.',
    aspect: 'portrait',
  },
  {
    id: 'tv-shows',
    label: 'TV Shows',
    tag: 'Series & Cartoons',
    group: 'tv',
    description: 'Save one standout series or animated classic per premiere year.',
    aspect: 'portrait',
  },
  {
    id: 'anime',
    label: 'Anime',
    tag: 'By Year',
    group: 'tv',
    description: 'Save one legendary anime series from each release year.',
    aspect: 'portrait',
  },
  {
    id: 'music-india',
    label: 'Songs (Bollywood & Desi)',
    tag: 'With Audio',
    group: 'music',
    description: 'Audition 15s audio previews and save one Indian hit per year.',
    aspect: 'square',
  },
  {
    id: 'music-foreign',
    label: 'Songs (Foreign / Global)',
    tag: 'With Audio',
    group: 'music',
    description: 'Audition 15s audio previews and save one international chart hit per year.',
    aspect: 'square',
  },
  {
    id: 'music-all',
    label: 'Songs (Global + Desi Mix)',
    tag: 'With Audio',
    group: 'music',
    description: 'Worldwide and Bollywood hits side by side for each year with audio previews.',
    aspect: 'square',
  },
];

export const SAVE_ONE_SPANS: Array<{ id: SaveOneSpanId; label: string }> = [
  { id: 'all', label: 'All Years' },
  { id: '1980s', label: '1980s' },
  { id: '1990s', label: '1990s' },
  { id: '2000s', label: '2000s' },
  { id: '2010s', label: '2010s' },
  { id: '2020s', label: '2020s' },
];

export function matchesSaveOneSpan(year: number, span: SaveOneSpanId): boolean {
  switch (span) {
    case '1980s':
      return year >= 1980 && year <= 1989;
    case '1990s':
      return year >= 1990 && year <= 1999;
    case '2000s':
      return year >= 2000 && year <= 2009;
    case '2010s':
      return year >= 2010 && year <= 2019;
    case '2020s':
      return year >= 2020 && year <= 2029;
    default:
      return year >= 1980 && year <= 2029;
  }
}

export function filterBucketsBySpan(
  buckets: SaveOneYearBucket[],
  span: SaveOneSpanId,
  optionsPerYear = 6,
): SaveOneYearBucket[] {
  const safeLimit = Math.max(2, Math.min(8, optionsPerYear));
  return buckets
    .filter((b) => matchesSaveOneSpan(b.year, span) && b.items.length >= 2)
    .map((b) => ({
      year: b.year,
      items: b.items.slice(0, safeLimit),
    }))
    .sort((a, b) => a.year - b.year);
}

/**
 * Groups verified music tracks into Save One year buckets (max 1 song per artist per year
 * so every year stays varied and fair), sorted chronologically.
 */
export function buildMusicYearBuckets(
  tracks: readonly CatalogTrack[],
  optionsPerYear = 6,
): SaveOneYearBucket[] {
  const byYear = new Map<number, CatalogTrack[]>();
  for (const t of tracks) {
    if (!t.releaseYear || t.releaseYear < 1980 || t.releaseYear > 2026) continue;
    const list = byYear.get(t.releaseYear) ?? [];
    list.push(t);
    byYear.set(t.releaseYear, list);
  }

  const buckets: SaveOneYearBucket[] = [];
  const years = [...byYear.keys()].sort((a, b) => a - b);

  for (const year of years) {
    const rawList = byYear.get(year) ?? [];
    const picked: SaveOneItem[] = [];
    const usedArtists = new Set<string>();
    const usedTitles = new Set<string>();

    for (const track of rawList) {
      const primaryArtist = (track.artistName.split(/,|&|\bfeat\b|\bft\b/i)[0] ?? track.artistName)
        .toLowerCase()
        .trim();
      const titleKey = track.title.toLowerCase().trim();
      if (usedArtists.has(primaryArtist) || usedTitles.has(titleKey)) continue;
      usedArtists.add(primaryArtist);
      usedTitles.add(titleKey);
      picked.push({
        id: String(track.id),
        title: track.title,
        subtitle: track.artistName,
        year,
        imageUrl: track.artworkUrl,
        trackId: track.id,
        fallbackQuery: `${track.title} ${track.artistName}`,
      });
      if (picked.length >= Math.max(8, optionsPerYear)) break;
    }

    if (picked.length >= 4) {
      buckets.push({ year, items: picked });
    }
  }

  return buckets;
}

/**
 * Computes rounded community share percentages per option for a given year.
 * When zero total votes exist, every option honestly reports 0 votes and 0%.
 */
export function computeOptionPercentages(
  yearVotes: Record<string, number> | undefined,
  optionIds: readonly string[],
): { shares: Record<string, SaveOneOptionShare>; totalVotes: number } {
  const shares: Record<string, SaveOneOptionShare> = {};
  let totalVotes = 0;

  for (const id of optionIds) {
    const v = Math.max(0, Math.floor(yearVotes?.[id] ?? 0));
    totalVotes += v;
  }

  if (totalVotes === 0) {
    for (const id of optionIds) {
      shares[id] = { votes: 0, percent: 0 };
    }
    return { shares, totalVotes: 0 };
  }

  for (const id of optionIds) {
    const v = Math.max(0, Math.floor(yearVotes?.[id] ?? 0));
    shares[id] = {
      votes: v,
      percent: Math.round((v / totalVotes) * 100),
    };
  }

  return { shares, totalVotes };
}

export function getDeathmatchRoundLabel(matchCount: number): string {
  if (matchCount === 1) return 'Final';
  if (matchCount === 2) return 'Semifinals';
  if (matchCount <= 4) return 'Quarterfinals';
  if (matchCount <= 8) return 'Round of 16';
  return `Round (${matchCount * 2} Left)`;
}

/**
 * Builds the next round of 1v1 Deathmatch pairs from an ordered list of surviving items.
 * Automatically promotes any odd trailing item as a bye winner so brackets never stall.
 */
export function createDeathmatchRound(
  contestants: readonly SaveOneItem[],
  roundNumber = 1,
): DeathmatchMatch[] {
  const matches: DeathmatchMatch[] = [];
  const pairCount = Math.ceil(contestants.length / 2);
  const label = getDeathmatchRoundLabel(pairCount);

  for (let i = 0; i < contestants.length; i += 2) {
    const left = contestants[i]!;
    const right = contestants[i + 1] ?? null;
    matches.push({
      matchId: `r${roundNumber}-m${Math.floor(i / 2)}`,
      roundNumber,
      roundLabel: label,
      left,
      right,
      winnerId: right ? undefined : left.id,
    });
  }

  return matches;
}

export function extractRoundWinners(matches: readonly DeathmatchMatch[]): SaveOneItem[] {
  const winners: SaveOneItem[] = [];
  for (const m of matches) {
    if (m.winnerId === m.left.id) {
      winners.push(m.left);
    } else if (m.right && m.winnerId === m.right.id) {
      winners.push(m.right);
    }
  }
  return winners;
}

