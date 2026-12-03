import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { buildWorldScaleItemsFromPayloads } from '../../server/arcade/worldScaleHandler.ts';
import {
  evaluateEmojiMovieGuess,
  suggestEmojiMovies,
  type EmojiMoviePuzzle,
} from './arcade/emojiMoviesEngine.ts';
import {
  createInitialScalePair,
  pickNextScaleChallenger,
  resolveScaleGuess,
} from './arcade/scaleDuelEngine.ts';

function readJson<T>(relPath: string): T {
  const fullPath = resolve(process.cwd(), relPath);
  return JSON.parse(readFileSync(fullPath, 'utf8')) as T;
}

test('Cinema Emoji Quiz pack has >= 130 unique films across Bollywood, Classics, Pan-India, and Hollywood', () => {
  const movies = readJson<EmojiMoviePuzzle[]>('src/data/arcade/emoji-movies.json');
  assert.ok(movies.length >= 130, `Expected >=130 movies, got ${movies.length}`);

  const ids = new Set<string>();
  const eras = new Set<string>();
  for (const movie of movies) {
    assert.ok(!ids.has(movie.id), `Duplicate movie id ${movie.id}`);
    ids.add(movie.id);
    eras.add(movie.era);
    assert.ok(movie.emojis.trim().length > 0);
  }
  assert.deepEqual(
    ['Bollywood', 'Classics', 'Hollywood', 'Pan-India'].every((era) => eras.has(era)),
    true,
  );
});

test('emojiMoviesEngine handles aliases, minor typos, and search suggestions', () => {
  const movies = readJson<EmojiMoviePuzzle[]>('src/data/arcade/emoji-movies.json');
  const ddlj = movies.find((m) => m.id === 'mov-ddlj');
  assert.ok(ddlj);
  assert.equal(evaluateEmojiMovieGuess('ddlj', ddlj), true);
  assert.equal(evaluateEmojiMovieGuess('Sholay', ddlj), false);

  const inception = movies.find((m) => m.id === 'mov-inception');
  assert.ok(inception);
  assert.equal(evaluateEmojiMovieGuess('Inceptin', inception), true);

  const suggested = suggestEmojiMovies('zindagi', movies, 5);
  assert.ok(suggested.some((m) => m.id === 'mov-znmd'));
});

test('worldScaleHandler normalizer + scaleDuelEngine produce matching same-unit country duels', () => {
  const normalized = buildWorldScaleItemsFromPayloads(
    [
      {
        cca2: 'IN',
        cca3: 'IND',
        name: { common: 'India' },
        region: 'Asia',
        capital: ['New Delhi'],
        area: 3287590,
        borders: ['BGD', 'BTN', 'MMR', 'CHN', 'NPL', 'PAK'],
      },
      {
        cca2: 'JP',
        cca3: 'JPN',
        name: { common: 'Japan' },
        region: 'Asia',
        capital: ['Tokyo'],
        area: 377930,
        borders: [],
      },
      {
        cca2: 'BR',
        cca3: 'BRA',
        name: { common: 'Brazil' },
        region: 'Americas',
        capital: ['Brasília'],
        area: 8515767,
        borders: ['ARG', 'BOL', 'COL', 'GUF', 'GUY', 'PRY', 'PER', 'SUR', 'URY', 'VEN'],
      },
    ],
    [
      { countryiso3code: 'IND', date: '2023', value: 1438069596 },
      { countryiso3code: 'JPN', date: '2023', value: 124516650 },
      { countryiso3code: 'BRA', date: '2023', value: 211140729 },
    ],
  );

  assert.equal(normalized.countryCount, 3);
  assert.equal(normalized.items.length, 8); // 3 pop + 3 area + 2 borders (JPN has 0)

  const pair = createInitialScalePair(normalized.items, 'population', () => 0.1);
  assert.ok(pair);
  assert.equal(pair.anchor.metricId, pair.challenger.metricId);
  assert.equal(pair.anchor.unit, 'people');
  assert.notEqual(pair.anchor.id, pair.challenger.id);

  const next = pickNextScaleChallenger(
    normalized.items,
    pair.challenger,
    [pair.anchor.id, pair.challenger.id],
    () => 0,
  );
  assert.ok(next);
  assert.equal(next.metricId, pair.challenger.metricId);

  const higherOutcome = resolveScaleGuess(
    { ...pair.anchor, value: 100 },
    { ...pair.challenger, value: 250 },
    'higher',
  );
  assert.equal(higherOutcome.isCorrect, true);

  const tieOutcome = resolveScaleGuess(
    { ...pair.anchor, value: 100 },
    { ...pair.challenger, value: 100 },
    'lower',
  );
  assert.equal(tieOutcome.isCorrect, true);
  assert.equal(tieOutcome.isTie, true);
});
