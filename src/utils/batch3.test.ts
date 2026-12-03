import assert from 'node:assert/strict';
import test from 'node:test';
import { TRACK_CATALOG } from '../../server/multiplayer/catalogStore.ts';
import type { CatalogTrack } from '../types/game.ts';
import { buildArtistChoices } from './artistQuizEngine.ts';
import { artistsOverlap } from './matching.ts';
import {
  describeTimelineSlotLabel,
  evaluateTimelinePlacement,
  getTimelineEligibleTracks,
} from './timelineEngine.ts';

test('enriched catalog preserves releaseYear across >= 3000 mainstream tracks for Timeline', () => {
  const eligible = getTimelineEligibleTracks(TRACK_CATALOG);
  assert.ok(eligible.length >= 3000, `Expected >=3000 dated tracks, got ${eligible.length}`);
});

test('evaluateTimelinePlacement validates Before, Between, Boundary-Equal, and After slots', () => {
  const anchor2003: CatalogTrack & { releaseYear: number } = {
    id: 1,
    title: 'Kal Ho Naa Ho',
    trackName: 'Kal Ho Naa Ho',
    artistName: 'Sonu Nigam',
    albumName: 'Kal Ho Naa Ho',
    artworkUrl: '',
    category: 'bollywood-classics',
    releaseYear: 2003,
  };
  const anchor2013: CatalogTrack & { releaseYear: number } = {
    id: 2,
    title: 'Tum Hi Ho',
    trackName: 'Tum Hi Ho',
    artistName: 'Arijit Singh',
    albumName: 'Aashiqui 2',
    artworkUrl: '',
    category: 'modern-bollywood',
    releaseYear: 2013,
  };
  const timeline = [anchor2003, anchor2013];

  assert.equal(describeTimelineSlotLabel(timeline, 0), 'Before 2003');
  assert.equal(describeTimelineSlotLabel(timeline, 1), '2003 – 2013');
  assert.equal(describeTimelineSlotLabel(timeline, 2), 'After 2013');

  const track2007 = { ...anchor2003, id: 3, title: 'Mauja Hi Mauja', releaseYear: 2007 };
  const rightRes = evaluateTimelinePlacement(timeline, track2007, 1);
  assert.equal(rightRes.correct, true);
  assert.equal(rightRes.nextTimeline.length, 3);
  assert.deepEqual(
    rightRes.nextTimeline.map((t) => t.releaseYear),
    [2003, 2007, 2013],
  );

  // Boundary equal year (2013 placed between 2003 and 2013) is accepted as correct
  const tieTrack = { ...anchor2013, id: 4, title: 'Badtameez Dil', releaseYear: 2013 };
  assert.equal(evaluateTimelinePlacement(timeline, tieTrack, 1).correct, true);

  // Wrong slot (1975 song placed After 2013) returns missed and points to slot 0
  const track1975 = { ...anchor2003, id: 5, title: 'Kya Hua Tera Vada', releaseYear: 1975 };
  const wrongRes = evaluateTimelinePlacement(timeline, track1975, 2);
  assert.equal(wrongRes.correct, false);
  assert.equal(wrongRes.correctSlotIndex, 0);
  assert.equal(wrongRes.nextTimeline.length, 2);
});

test('buildArtistChoices produces 4 unique non-overlapping artist options with exactly 1 correct', () => {
  const samplePool = TRACK_CATALOG.filter((t) => t.category === 'punjabi').slice(0, 60);
  const target = samplePool[0];
  const choices = buildArtistChoices(target, samplePool, 4);

  assert.equal(choices.length, 4);
  assert.equal(choices.filter((c) => c.isCorrect).length, 1);

  const wrongChoices = choices.filter((c) => !c.isCorrect);
  assert.equal(wrongChoices.length, 3);
  for (const w of wrongChoices) {
    assert.equal(
      artistsOverlap(w.label, target.artistName),
      false,
      `Distractor "${w.label}" overlaps target "${target.artistName}"`,
    );
  }
});

