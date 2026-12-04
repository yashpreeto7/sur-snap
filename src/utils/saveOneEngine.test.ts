import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { readFile, rm } from 'node:fs/promises';
import test from 'node:test';
import { PACK_TRACKS, TRACK_CATALOG } from '../../server/multiplayer/catalogStore.ts';
import { createSaveOneVoteStore } from '../../server/arcade/saveOneVotesHandler.ts';
import type { CatalogTrack } from '../types/game.ts';
import { isVerifiedMediaThemeMatch } from './saveOneThemeMatcher.ts';
import {
  buildMusicYearBuckets,
  computeOptionPercentages,
  createDeathmatchRound,
  extractRoundWinners,
  filterBucketsBySpan,
} from './saveOneEngine.ts';

test('computeOptionPercentages starts honestly at 0% with zero votes and updates cleanly', () => {
  const empty = computeOptionPercentages(undefined, ['a', 'b', 'c']);
  assert.equal(empty.totalVotes, 0);
  assert.equal(empty.shares.a?.percent, 0);
  assert.equal(empty.shares.b?.percent, 0);

  const partial = computeOptionPercentages({ a: 3, c: 1 }, ['a', 'b', 'c']);
  assert.equal(partial.totalVotes, 4);
  assert.equal(partial.shares.a?.percent, 75);
  assert.equal(partial.shares.b?.percent, 0);
  assert.equal(partial.shares.c?.percent, 25);
});

test('filterBucketsBySpan filters decades and caps cards per year cleanly', () => {
  const mk = (year: number) => ({
    year,
    items: Array.from({ length: 8 }, (_, idx) => ({
      id: `${year}-${idx}`,
      title: `Item ${year}-${idx}`,
      subtitle: 'Studio',
      year,
      imageUrl: '',
    })),
  });
  const res = filterBucketsBySpan([mk(1985), mk(1999), mk(2005), mk(2022)], '2000s', 6);
  assert.equal(res.length, 1);
  assert.equal(res[0]?.year, 2005);
  assert.equal(res[0]?.items.length, 6);
});

test('createDeathmatchRound pairs contenders and promotes odd byes down to champion', () => {
  const items = [1998, 2001, 2004].map((y) => ({
    id: `id-${y}`,
    title: `Title ${y}`,
    subtitle: 'Creator',
    year: y,
    imageUrl: '',
  }));

  const round1 = createDeathmatchRound(items, 1);
  assert.equal(round1.length, 2);
  assert.equal(round1[1]?.right, null);
  assert.equal(round1[1]?.winnerId, 'id-2004');

  round1[0]!.winnerId = round1[0]!.left.id;
  const r2Inputs = extractRoundWinners(round1);
  assert.equal(r2Inputs.length, 2);

  const finalRound = createDeathmatchRound(r2Inputs, 2);
  assert.equal(finalRound.length, 1);
  assert.equal(finalRound[0]?.roundLabel, 'Final');
});

test('buildMusicYearBuckets deduplicates artists per year and requires >=4 items per year', () => {
  const tracks: CatalogTrack[] = [
    { id: 1, title: 'Song 1', trackName: 'Song 1', artistName: 'Arijit Singh', albumName: 'A', artworkUrl: 'u1', category: 'modern-bollywood', releaseYear: 2016 },
    { id: 2, title: 'Song 2', trackName: 'Song 2', artistName: 'Arijit Singh', albumName: 'A', artworkUrl: 'u2', category: 'modern-bollywood', releaseYear: 2016 },
    { id: 3, title: 'Song 3', trackName: 'Song 3', artistName: 'Pritam', albumName: 'B', artworkUrl: 'u3', category: 'modern-bollywood', releaseYear: 2016 },
    { id: 4, title: 'Song 4', trackName: 'Song 4', artistName: 'Badshah', albumName: 'C', artworkUrl: 'u4', category: 'modern-bollywood', releaseYear: 2016 },
    { id: 5, title: 'Song 5', trackName: 'Song 5', artistName: 'Neha Kakkar', albumName: 'D', artworkUrl: 'u5', category: 'modern-bollywood', releaseYear: 2016 },
  ];
  const buckets = buildMusicYearBuckets(tracks, 6);
  assert.equal(buckets.length, 1);
  assert.equal(buckets[0]?.items.length, 4);
});

test('SaveOneVoteStore starts empty (0%), deduplicates by voterId, and accumulates distinct voters', async () => {
  const tempFile = path.join(os.tmpdir(), `mehfil-votes-${Date.now()}.json`);
  const store = createSaveOneVoteStore(tempFile);

  const initial = await store.getDeckVotes('games');
  assert.equal(initial.totalVotes, 0);

  const v1First = await store.recordVote('games', 2004, 'vg-2004-hl2', 'voter-aaa');
  assert.equal(v1First.alreadyVoted, false);

  // Same user clicking the same movie/year multiple times is ignored
  const v1Dup = await store.recordVote('games', 2004, 'vg-2004-hl2', 'voter-aaa');
  assert.equal(v1Dup.alreadyVoted, true);
  assert.equal(v1Dup.totalYearVotes, 1);

  const v2 = await store.recordVote('games', 2004, 'vg-2004-hl2', 'voter-bbb');
  assert.equal(v2.alreadyVoted, false);

  const v3 = await store.recordVote('games', 2004, 'vg-2004-gta', 'voter-ccc');
  assert.equal(v3.alreadyVoted, false);

  assert.equal(v3.totalYearVotes, 3);
  assert.equal(v3.yearCounts['vg-2004-hl2'], 2);
  assert.equal(v3.yearCounts['vg-2004-gta'], 1);

  await rm(tempFile, { force: true });
});

test('expanded 10k catalog keeps Punjabi locked at 845 and populates foreign-hits cleanly', () => {
  assert.ok(TRACK_CATALOG.length >= 10000, `Expected >=10000 tracks, got ${TRACK_CATALOG.length}`);
  assert.equal(PACK_TRACKS.punjabi.length, 845);
  assert.ok(PACK_TRACKS['foreign-hits'].length >= 1800);
  const uniqueIds = new Set(TRACK_CATALOG.map((t) => t.id));
  assert.equal(uniqueIds.size, TRACK_CATALOG.length);
});

test('Save One external JSON decks cover >= 35 years each with exact release years and unique entries', async () => {
  const dir = path.resolve(process.cwd(), 'src/data/save-one');
  for (const name of ['games', 'movies-global', 'movies-bollywood', 'tv-shows', 'anime']) {
    const raw = JSON.parse(await readFile(path.join(dir, `${name}.json`), 'utf8')) as Array<{
      year: number;
      items: Array<{ id: string; title: string; subtitle: string; year: number }>;
    }>;
    assert.ok(raw.length >= 35, `Expected >=35 years for ${name}, got ${raw.length}`);
    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();
    for (const b of raw) {
      assert.ok(b.items.length >= 4 && Boolean(b.items[0]?.title));
      for (const it of b.items) {
        assert.equal(seenIds.has(it.id), false, `Duplicate ID in ${name}: ${it.id}`);
        seenIds.add(it.id);
        if (name === 'games' || name === 'movies-global') {
          const titleKey = it.title.toLowerCase();
          assert.equal(seenTitles.has(titleKey), false, `Duplicate across years in ${name}: ${it.title}`);
          seenTitles.add(titleKey);
        }
        const match = String(it.subtitle || '').match(/\b(19\d{2}|20\d{2})\b/);
        if (match) {
          assert.equal(Number(match[1]), b.year, `Year mismatch in ${name}: ${it.title} (${it.subtitle}) in ${b.year}`);
        }
      }
    }
  }
});

test('isVerifiedMediaThemeMatch accepts authentic OST matches and rejects karaoke/covers/old years', () => {
  assert.equal(
    isVerifiedMediaThemeMatch('Om Shanti Om', 2007, 'movies', {
      trackId: 101,
      trackName: 'Deewangi Deewangi',
      artistName: 'Vishal-Shekhar',
      collectionName: 'Om Shanti Om (Original Motion Picture Soundtrack)',
      releaseDate: '2007-09-18',
    }, { isBollywood: true }),
    true,
  );

  assert.equal(
    isVerifiedMediaThemeMatch('Halo 3', 2007, 'games', {
      trackId: 102,
      trackName: 'Finish the Fight',
      artistName: "Martin O'Donnell",
      collectionName: 'Halo 3 (Original Soundtrack)',
      releaseDate: '2007-11-20',
    }),
    true,
  );

  // Reject karaoke / 8-bit cover spam, film-score bleeds, and old mismatched releases
  assert.equal(
    isVerifiedMediaThemeMatch('Adventure', 1980, 'games', {
      trackId: 105,
      trackName: 'The Adventure Begins',
      artistName: 'Howard Shore',
      collectionName: 'The Hobbit: An Unexpected Journey (Original Motion Picture Soundtrack)',
      releaseDate: '2012-12-11',
    }),
    false,
  );
  assert.equal(
    isVerifiedMediaThemeMatch('Rogue', 1980, 'games', {
      trackId: 106,
      trackName: 'Hope',
      artistName: 'Michael Giacchino',
      collectionName: 'Rogue One: A Star Wars Story (Original Motion Picture Soundtrack)',
      releaseDate: '2016-12-16',
    }),
    false,
  );
  assert.equal(
    isVerifiedMediaThemeMatch('Portal', 2007, 'games', {
      trackId: 107,
      trackName: 'Portal / The Hall of Everything',
      artistName: 'Trent Reznor & Atticus Ross',
      collectionName: 'The Social Network (Original Score)',
      releaseDate: '2010-09-28',
    }),
    false,
  );
  assert.equal(
    isVerifiedMediaThemeMatch('Halo 3', 2007, 'games', {
      trackId: 103,
      trackName: 'Halo 3 Theme (8-Bit Cover)',
      artistName: 'Random Channel',
      collectionName: '8-Bit Video Game Covers',
      releaseDate: '2019-01-01',
    }),
    false,
  );
  assert.equal(
    isVerifiedMediaThemeMatch('Interstellar', 2014, 'movies', {
      trackId: 104,
      trackName: 'Interstellar Travel',
      artistName: 'Old Synth',
      collectionName: 'Interstellar',
      releaseDate: '1999-01-01',
    }),
    false,
  );
});

