import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { pickRandomRarePrompt } from '../../server/arcade/rarePromptsStore.ts';
import {
  evaluateConnectionsGuess,
  type ConnectionsDifficulty,
  type ConnectionsPuzzle,
} from './arcade/connectionsEngine.ts';
import {
  getSortedRevealAnswers,
  matchPromptAnswer,
  type RarePrompt,
} from './arcade/deepDiveEngine.ts';
import {
  evaluateEmojiMovieGuess,
  suggestEmojiMovies,
  type EmojiMoviePuzzle,
} from './arcade/emojiMoviesEngine.ts';
import {
  createInitialScalePair,
  pickNextScaleChallenger,
  resolveScaleGuess,
  type ScaleDuelItem,
} from './arcade/scaleDuelEngine.ts';

function readJson<T>(relPath: string): T {
  const fullPath = resolve(process.cwd(), relPath);
  return JSON.parse(readFileSync(fullPath, 'utf8')) as T;
}

test('Batch 5 datasets are complete, valid, and free of duplicate board words', () => {
  const prompts = readJson<RarePrompt[]>('src/data/arcade/rare-prompts.json');
  assert.ok(prompts.length >= 20, `Expected >=20 prompts, got ${prompts.length}`);
  for (const prompt of prompts) {
    assert.ok(prompt.answers.length >= 8, `${prompt.id} needs >= 8 answers`);
  }

  const scaleItems = readJson<ScaleDuelItem[]>('src/data/arcade/scale-duel.json');
  assert.ok(scaleItems.length >= 40);
  const metricCounts = new Map<string, number>();
  for (const item of scaleItems) {
    metricCounts.set(item.metricId, (metricCounts.get(item.metricId) ?? 0) + 1);
  }
  for (const [metricId, count] of metricCounts.entries()) {
    assert.ok(count >= 4, `Metric ${metricId} needs >=4 items for pairing`);
  }

  const puzzles = readJson<ConnectionsPuzzle[]>('src/data/arcade/connections-puzzles.json');
  assert.ok(puzzles.length >= 16);
  for (const puzzle of puzzles) {
    const words = puzzle.groups.flatMap((g) => g.words);
    assert.equal(puzzle.groups.length, 4);
    assert.equal(words.length, 16);
    assert.equal(new Set(words).size, 16, `Duplicate words in puzzle ${puzzle.id}`);
  }

  const movies = readJson<EmojiMoviePuzzle[]>('src/data/arcade/emoji-movies.json');
  assert.ok(movies.length >= 40);
});

test('deepDiveEngine scores rare vs crowd-pleaser modes accurately with alias & typo tolerance', () => {
  const samplePrompt: RarePrompt = {
    id: 'test-prompt',
    prompt: 'Name an Indian Nobel Laureate or Oscar Winner',
    category: 'Culture',
    answers: [
      { text: 'Rabindranath Tagore', aliases: ['Tagore'], rank: 1 },
      { text: 'C. V. Raman', aliases: ['CV Raman'], rank: 5 },
      { text: 'Resul Pookutty', aliases: ['Pookutty'], rank: 10 },
    ],
  };

  const rareHit = matchPromptAnswer('pookutty', samplePrompt, 'deep-dive');
  assert.equal(rareHit.matched, true);
  assert.equal(rareHit.entry?.text, 'Resul Pookutty');
  assert.equal(rareHit.depthMeters, 1000);
  assert.equal(rareHit.points, 1000);

  const commonInDeep = matchPromptAnswer('Tagore', samplePrompt, 'deep-dive');
  assert.equal(commonInDeep.matched, true);
  assert.equal(commonInDeep.points, 100);

  // Crowd Pleaser flips scoring so rank 1 wins top points
  const commonInCrowd = matchPromptAnswer('Rabindranath Tagore', samplePrompt, 'crowd-pleaser');
  assert.equal(commonInCrowd.points, 1000);

  const typoHit = matchPromptAnswer('Rabindranth Tagore', samplePrompt, 'deep-dive');
  assert.equal(typoHit.matched, true);

  const sortedRare = getSortedRevealAnswers(samplePrompt, 'deep-dive');
  assert.equal(sortedRare[0].text, 'Resul Pookutty');
});

test('scaleDuelEngine keeps benchmark and challenger strictly on matching metricId/unit', () => {
  const items = readJson<ScaleDuelItem[]>('src/data/arcade/scale-duel.json');
  const pair = createInitialScalePair(items, 'all', () => 0.25);
  assert.ok(pair);
  assert.equal(pair.anchor.metricId, pair.challenger.metricId);
  assert.equal(pair.anchor.unit, pair.challenger.unit);
  assert.notEqual(pair.anchor.id, pair.challenger.id);

  const next = pickNextScaleChallenger(items, pair.challenger, [pair.anchor.id, pair.challenger.id], () => 0.4);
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

test('connectionsEngine detects solved, one-away, and miss boards accurately', () => {
  const puzzles = readJson<ConnectionsPuzzle[]>('src/data/arcade/connections-puzzles.json');
  const first = puzzles[0];
  const empty = new Set<ConnectionsDifficulty>();

  const solved = evaluateConnectionsGuess(first, first.groups[0].words, empty);
  assert.equal(solved.outcome, 'solved');

  const oneAway = evaluateConnectionsGuess(
    first,
    [first.groups[0].words[0], first.groups[0].words[1], first.groups[0].words[2], first.groups[1].words[0]],
    empty,
  );
  assert.equal(oneAway.outcome, 'one-away');

  const miss = evaluateConnectionsGuess(
    first,
    [first.groups[0].words[0], first.groups[1].words[0], first.groups[2].words[0], first.groups[3].words[0]],
    empty,
  );
  assert.equal(miss.outcome, 'miss');
});

test('emojiMoviesEngine and rarePromptsStore resolve aliases and prompts cleanly', () => {
  const movies = readJson<EmojiMoviePuzzle[]>('src/data/arcade/emoji-movies.json');
  const ddlj = movies.find((m) => m.id === 'mov-ddlj');
  assert.ok(ddlj);
  assert.equal(evaluateEmojiMovieGuess('ddlj', ddlj), true);
  assert.equal(evaluateEmojiMovieGuess('Sholay', ddlj), false);

  const suggested = suggestEmojiMovies('zindagi', movies, 5);
  assert.ok(suggested.some((m) => m.id === 'mov-znmd'));

  const picked = pickRandomRarePrompt(new Set(), () => 0);
  assert.ok(picked.prompt.length > 5);
});
