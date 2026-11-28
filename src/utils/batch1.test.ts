import assert from 'node:assert/strict';
import test from 'node:test';
import { getBuiltinTracksForPackIds, PACK_TRACKS, TRACK_CATALOG } from '../../server/multiplayer/catalogStore.ts';
import { CATEGORIES } from '../data/categories.ts';
import type { CustomPlaylist } from '../types/game.ts';
import { parsePackBackupJson, serializePackBackup } from './packBackup.ts';
import {
  collectRoomCustomTracks,
  formatPackSelectionName,
  normalizePackIds,
  togglePackInSelection,
} from './packSelection.ts';

test('serializePackBackup and parsePackBackupJson round-trip custom packs and validate errors', () => {
  const samplePack: CustomPlaylist = {
    id: 'pl-1',
    name: 'Weekend Punjabi Mix',
    source: 'youtube',
    sourceUrl: 'https://music.youtube.com/playlist?list=TEST',
    createdAt: 1700000000000,
    disabledIds: [999],
    tracks: [
      {
        id: 999,
        title: 'Blocked Song',
        trackName: 'Blocked Song',
        artistName: 'Karan Aujla',
        albumName: 'Single',
        artworkUrl: 'https://example.com/1.jpg',
        category: 'punjabi',
      },
      {
        id: 1001,
        title: '52 Bars',
        trackName: '52 Bars',
        artistName: 'Karan Aujla & Ikky',
        albumName: 'Four You',
        artworkUrl: 'https://example.com/2.jpg',
        category: 'punjabi',
      },
    ],
  };

  const json = serializePackBackup(samplePack);
  const restored = parsePackBackupJson(json);

  assert.equal(restored.name, 'Weekend Punjabi Mix');
  assert.equal(restored.source, 'youtube');
  assert.equal(restored.tracks.length, 2);
  assert.deepEqual(restored.disabledIds, [999]);
  assert.notEqual(restored.id, samplePack.id);

  assert.throws(() => parsePackBackupJson('{not valid json'), /not valid json/i);
  assert.throws(() => parsePackBackupJson(JSON.stringify({ tracks: [] })), /no tracks/i);
});

test('code-split catalog packs load >= 2500 songs and support multi-pack merging', () => {
  assert.ok(TRACK_CATALOG.length >= 2500, `Expected >=2500 tracks, got ${TRACK_CATALOG.length}`);
  const mixed = getBuiltinTracksForPackIds(['desi-pop', 'punjabi']);
  assert.equal(mixed.length, PACK_TRACKS['desi-pop'].length + PACK_TRACKS.punjabi.length);
  assert.ok(mixed.some((t) => t.category === 'desi-pop'));
  assert.ok(mixed.some((t) => t.category === 'punjabi'));
});

test('multi-pack selection helpers normalize, toggle, format names, and gather custom tracks', () => {
  assert.deepEqual(normalizePackIds(undefined), ['all-india']);
  assert.deepEqual(normalizePackIds(['all-india', 'desi-pop']), ['desi-pop']);
  assert.deepEqual(normalizePackIds(['desi-pop', 'punjabi', 'desi-pop']), ['desi-pop', 'punjabi']);

  // Toggling from all-india moves straight into chosen pack
  const one = togglePackInSelection(['all-india'], 'desi-pop');
  assert.deepEqual(one, ['desi-pop']);

  // Toggling second pack mixes both
  const two = togglePackInSelection(one, 'punjabi');
  assert.deepEqual(two, ['desi-pop', 'punjabi']);
  assert.equal(formatPackSelectionName(two, CATEGORIES), 'Desi Pop & Viral + Punjabi Bangers');

  // Adding a third collapses excess names concisely
  const three = togglePackInSelection(two, 'dhh-indie');
  assert.equal(
    formatPackSelectionName(three, CATEGORIES),
    'Desi Pop & Viral + Punjabi Bangers +1 more',
  );

  // Toggling all-india clears back to All India
  assert.deepEqual(togglePackInSelection(three, 'all-india'), ['all-india']);

  // Unchecking the last specific pack falls back to all-india
  assert.deepEqual(togglePackInSelection(['punjabi'], 'punjabi'), ['all-india']);

  const customList: CustomPlaylist[] = [
    {
      id: 'pl-custom-1',
      name: 'Gym Heat',
      source: 'spotify',
      sourceUrl: '',
      createdAt: 1,
      disabledIds: [11],
      tracks: [
        {
          id: 11,
          title: 'Disabled Track',
          trackName: 'Disabled Track',
          artistName: 'Seedhe Maut',
          albumName: '',
          artworkUrl: '',
          category: 'dhh-indie',
        },
        {
          id: 22,
          title: 'Nanchaku',
          trackName: 'Nanchaku',
          artistName: 'Seedhe Maut & MC STAN',
          albumName: 'N',
          artworkUrl: '',
          category: 'dhh-indie',
        },
      ],
    },
  ];

  assert.equal(collectRoomCustomTracks(['desi-pop', 'punjabi'], customList), undefined);
  const customTracks = collectRoomCustomTracks(['custom:pl-custom-1', 'punjabi'], customList);
  assert.ok(customTracks);
  assert.equal(customTracks.length, 1);
  assert.equal(customTracks[0].title, 'Nanchaku');
});
