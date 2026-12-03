import type { CatalogTrack } from '../types/game.ts';
import { artistsOverlap, normalizeText } from './matching.ts';

export interface ArtistChoiceOption {
  label: string;
  isCorrect: boolean;
}

const FALLBACK_INDIAN_ARTISTS = [
  'Arijit Singh',
  'Shreya Ghoshal',
  'Diljit Dosanjh',
  'Kishore Kumar',
  'Pritam',
  'Badshah',
  'Sunidhi Chauhan',
  'Sonu Nigam',
  'Karan Aujla',
  'AP Dhillon',
  'A.R. Rahman',
  'Raftaar',
  'KR$NA',
  'Seedhe Maut',
];

function primaryDisplayArtist(rawArtist: string): string {
  const parts = rawArtist
    .split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bwith\b|\bx\b)\s*/i)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);
  // Prefer the headline vocalist when soundtrack credits list composer first (common on Indian tracks),
  // or fallback to clean raw string if concise.
  if (rawArtist.length <= 30 || parts.length === 0) {
    return rawArtist.trim();
  }
  return parts.slice(0, 2).join(' & ');
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates 4 unambiguous artist choices (1 correct + 3 non-overlapping distractors)
 * drawn preferentially from the same pack pool.
 */
export function buildArtistChoices(
  target: CatalogTrack,
  pool: readonly CatalogTrack[],
  choiceCount = 4,
): ArtistChoiceOption[] {
  const correctLabel = primaryDisplayArtist(target.artistName);
  const chosenLabels: string[] = [correctLabel];
  const seenNorm = new Set<string>([normalizeText(correctLabel)]);

  const candidateTracks = shuffleArray(
    pool.filter((t) => t.id !== target.id && t.category === target.category),
  ).concat(shuffleArray(pool.filter((t) => t.id !== target.id && t.category !== target.category)));

  for (const cand of candidateTracks) {
    if (chosenLabels.length >= choiceCount) break;
    const candLabel = primaryDisplayArtist(cand.artistName);
    const norm = normalizeText(candLabel);
    if (!norm || seenNorm.has(norm)) continue;
    if (chosenLabels.some((existing) => artistsOverlap(existing, candLabel))) continue;
    if (artistsOverlap(target.artistName, cand.artistName)) continue;

    seenNorm.add(norm);
    chosenLabels.push(candLabel);
  }

  for (const fallback of shuffleArray(FALLBACK_INDIAN_ARTISTS)) {
    if (chosenLabels.length >= choiceCount) break;
    const norm = normalizeText(fallback);
    if (!norm || seenNorm.has(norm)) continue;
    if (chosenLabels.some((existing) => artistsOverlap(existing, fallback))) continue;
    if (artistsOverlap(target.artistName, fallback)) continue;

    seenNorm.add(norm);
    chosenLabels.push(fallback);
  }

  return shuffleArray(
    chosenLabels.map((label, idx) => ({
      label,
      isCorrect: idx === 0,
    })),
  );
}

