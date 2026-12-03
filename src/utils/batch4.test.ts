import assert from 'node:assert/strict';
import test from 'node:test';
import { getSnippetPlaybackWindow } from '../types/game.ts';

test('getSnippetPlaybackWindow computes Intro, Hook (~14s), and Checkpoint offsets accurately', () => {
  // Intro mode without checkpoint
  assert.deepEqual(getSnippetPlaybackWindow(2, false, 'intro', 30), {
    startSec: 0,
    endSec: 3,
    anchorSec: 0,
    durationSec: 3,
  });

  // Intro mode with checkpoint at 3s step (prev = 1s)
  assert.deepEqual(getSnippetPlaybackWindow(2, true, 'intro', 30), {
    startSec: 1,
    endSec: 3,
    anchorSec: 0,
    durationSec: 3,
  });

  // Hook mode starts at 14s and plays 3s snippet (14s -> 17s)
  assert.deepEqual(getSnippetPlaybackWindow(2, false, 'hook', 30), {
    startSec: 14,
    endSec: 17,
    anchorSec: 14,
    durationSec: 3,
  });

  // Hook + Checkpoint starts at 14 + 1 = 15s and ends at 17s
  assert.deepEqual(getSnippetPlaybackWindow(2, true, 'hook', 30), {
    startSec: 15,
    endSec: 17,
    anchorSec: 14,
    durationSec: 3,
  });

  // 30s step without checkpoint plays full clip 0s -> 30s; with checkpoint plays 15s -> 30s
  assert.deepEqual(getSnippetPlaybackWindow(5, false, 'hook', 30), {
    startSec: 0,
    endSec: 30,
    anchorSec: 0,
    durationSec: 30,
  });
  assert.deepEqual(getSnippetPlaybackWindow(5, true, 'hook', 30), {
    startSec: 15,
    endSec: 30,
    anchorSec: 0,
    durationSec: 30,
  });
});
