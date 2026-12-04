import assert from 'node:assert/strict';
import test from 'node:test';
import type { PublicRoomState, ServerWsMessage } from '../../src/types/multiplayer.ts';
import {
  BUZZ_PENALTY_POINTS,
  BUZZ_WINDOW_DURATION_MS,
  RACE_ROUND_DURATION_MS,
  RoomManager,
  SYNC_STEP_DURATION_MS,
} from './roomManager.ts';
import type { RoomTrackResolver } from './trackResolver.ts';

function createStubResolver(trackId = 101): RoomTrackResolver {
  let seq = 0;
  return async () => {
    seq += 1;
    return {
      previewUrl: `https://audio-ssl.itunes.apple.com/fake-${seq}.m4a`,
      track: {
        id: trackId + seq - 1,
        title: `Kesariya ${seq}`,
        trackName: `Kesariya ${seq} (From "Brahmastra")`,
        artistName: 'Arijit Singh',
        albumName: 'Brahmastra',
        artworkUrl: 'https://example.com/art.jpg',
      },
    };
  };
}

function createHarness(trackResolver = createStubResolver(), nowFn = () => 1_000_000) {
  const broadcasts: Array<{ code: string; state: PublicRoomState; recipients: string[] }> = [];
  const directMessages = new Map<string, ServerWsMessage[]>();

  const manager = new RoomManager({
    nowFn,
    trackResolver,
    onRoomUpdate: (code, state, recipients) => {
      broadcasts.push({ code, state, recipients });
    },
    onPlayerMessage: (playerId, msg) => {
      const list = directMessages.get(playerId) ?? [];
      list.push(msg);
      directMessages.set(playerId, list);
    },
  });

  const lastMessage = (playerId: string) => {
    const list = directMessages.get(playerId) ?? [];
    return list[list.length - 1];
  };

  return { manager, broadcasts, directMessages, lastMessage };
}

test('Room lifecycle: create, join validation, reconnect token, and host migration', () => {
  const { manager, lastMessage } = createHarness();
  const created = manager.createRoom('p1', 'Yash', {
    mode: 'classic-sync',
    packId: 'all-india',
    packName: 'All India Mix',
    roundCount: 5,
  });
  assert.ok(created);
  assert.equal(created.players.length, 1);
  assert.equal(created.players[0].isHost, true);

  const p1Session = lastMessage('p1');
  assert.equal(p1Session?.type, 'session_assigned');
  const p1Token = p1Session.type === 'session_assigned' ? p1Session.reconnectToken : '';

  // Duplicate nickname rejected
  const dup = manager.joinRoom('p2', created.code, 'yash');
  assert.equal(dup, null);
  assert.equal(lastMessage('p2')?.type, 'error');

  // Valid second player joins
  const joined = manager.joinRoom('p2', created.code, 'Aman');
  assert.ok(joined);
  assert.equal(joined.players.length, 2);

  // Host leaves -> Aman becomes host
  manager.leaveRoom('p1');
  const afterLeave = manager.getPublicRoomState(created.code);
  assert.ok(afterLeave);
  assert.equal(afterLeave.players.length, 1);
  assert.equal(afterLeave.players[0].name, 'Aman');
  assert.equal(afterLeave.players[0].isHost, true);

  // Token is gone because leaving in lobby removes the player; joining cleanly works
  const rejoined = manager.joinRoom('p1-new', created.code, 'Yash', p1Token);
  assert.ok(rejoined);
  assert.equal(rejoined.players.length, 2);

  manager.destroyRoom(created.code);
});

test('Anti-spoiler & classic-sync flow: hidden target during play, early step/round advance, reconnect preserves score', async () => {
  let clock = 10_000;
  const { manager, lastMessage } = createHarness(createStubResolver(500), () => clock);

  const room = manager.createRoom('host', 'Yash', {
    mode: 'classic-sync',
    packId: 'all-india',
    packName: 'All India Mix',
    roundCount: 2,
  });
  assert.ok(room);
  manager.joinRoom('guest', room.code, 'Riya');
  const guestSession = lastMessage('guest');
  const guestToken = guestSession?.type === 'session_assigned' ? guestSession.reconnectToken : '';

  await manager.startMatch('host');
  const loadingState = manager.getPublicRoomState(room.code);
  assert.equal(loadingState?.phase, 'loading-round');
  assert.equal(loadingState?.revealedTrack, null);
  assert.ok(loadingState?.audioUrl?.includes('/api/rooms/'));

  manager.markRoundReady('host', 0);
  manager.markRoundReady('guest', 0);

  const playState = manager.getPublicRoomState(room.code);
  assert.equal(playState?.phase, 'playing');
  assert.equal(playState?.stepIndex, 0);
  assert.equal(playState?.revealedTrack, null);

  // Mid-round join blocked without reconnect token
  assert.equal(manager.joinRoom('intruder', room.code, 'Eve'), null);

  // Host gets artist-match on step 0, guest skips step 0 -> early advance to step 1!
  manager.submitGuess('host', 0, {
    id: 999,
    title: 'Tum Hi Ho',
    artistName: 'Arijit Singh',
  });
  const hostMsg = lastMessage('host');
  assert.equal(hostMsg?.type, 'guess_feedback');
  if (hostMsg?.type === 'guess_feedback') {
    assert.equal(hostMsg.status, 'artist-match');
  }

  manager.playerSkip('guest', 0);
  const step1State = manager.getPublicRoomState(room.code);
  assert.equal(step1State?.stepIndex, 1);

  // Host solves at step 1, then guest solves -> enters round-reveal with track revealed
  clock += 3_000;
  manager.submitGuess('host', 0, { id: 500, title: 'Kesariya 1', artistName: 'Arijit Singh' });
  manager.submitGuess('guest', 0, { id: 500, title: 'Kesariya 1', artistName: 'Arijit Singh' });

  const revealState = manager.getPublicRoomState(room.code);
  assert.equal(revealState?.phase, 'round-reveal');
  assert.equal(revealState?.revealedTrack?.id, 500);

  // Guest disconnects & reconnects mid-match with token -> retains score
  const guestBeforeScore = revealState?.players.find((p) => p.name === 'Riya')?.score ?? 0;
  assert.ok(guestBeforeScore >= 800);
  manager.handleDisconnect('guest');
  const reconnected = manager.joinRoom('guest-ws-2', room.code, 'Riya', guestToken);
  assert.ok(reconnected);
  assert.equal(reconnected.players.find((p) => p.name === 'Riya')?.score, guestBeforeScore);

  manager.destroyRoom(room.code);
});

test('Speed-race flow: independent skips advance per-player attemptIndex and ends early when all finish', async () => {
  let clock = 20_000;
  const { manager } = createHarness(createStubResolver(700), () => clock);

  const room = manager.createRoom('host', 'Host', {
    mode: 'speed-race',
    packId: 'all-india',
    packName: 'All India Mix',
    roundCount: 1,
  });
  assert.ok(room);
  manager.joinRoom('p2', room.code, 'Player2');

  await manager.startMatch('host');
  manager.markRoundReady('host', 0);
  manager.markRoundReady('p2', 0);

  // Host skips 2 times -> attemptIndex 2 (3rd box = 650 base)
  manager.playerSkip('host', 0);
  manager.playerSkip('host', 0);

  const midState = manager.getPublicRoomState(room.code);
  assert.equal(midState?.players.find((p) => p.id === 'host')?.attemptIndex, 2);
  assert.equal(midState?.players.find((p) => p.id === 'p2')?.attemptIndex, 0);

  // Host solves, Player2 skips through remaining 6 attempts -> immediate round-reveal
  clock += 5_000;
  manager.submitGuess('host', 0, { id: 700, title: 'Kesariya 1', artistName: 'Arijit Singh' });
  for (let i = 0; i < 6; i += 1) {
    manager.playerSkip('p2', 0);
  }

  const revealed = manager.getPublicRoomState(room.code);
  assert.equal(revealed?.phase, 'round-reveal');
  const hostScore = revealed?.players.find((p) => p.id === 'host')?.score ?? 0;
  assert.ok(hostScore > 650);

  // Host advances final reveal -> finished
  manager.nextRound('host');
  assert.equal(manager.getPublicRoomState(room.code)?.phase, 'finished');

  manager.destroyRoom(room.code);
});

test('Buzz-in flow: exclusive buzz lock, negative penalty + step cooldown on miss, and immediate win on correct buzz', async () => {
  assert.equal(SYNC_STEP_DURATION_MS, 60_000);
  assert.equal(RACE_ROUND_DURATION_MS, 60_000);
  assert.equal(BUZZ_WINDOW_DURATION_MS, 40_000);

  const { manager, lastMessage } = createHarness(createStubResolver(900), () => 50_000);

  const room = manager.createRoom('p1', 'One', {
    mode: 'buzz-in',
    packId: 'all-india',
    packName: 'All India Mix',
    roundCount: 2,
  });
  assert.ok(room);
  manager.joinRoom('p2', room.code, 'Two');

  await manager.startMatch('p1');
  manager.markRoundReady('p1', 0);
  manager.markRoundReady('p2', 0);

  // p1 buzzes first, p2 cannot steal
  manager.buzzIn('p1', 0);
  manager.buzzIn('p2', 0);
  const buzzState = manager.getPublicRoomState(room.code);
  assert.equal(buzzState?.phase, 'buzz-window');
  assert.equal(buzzState?.buzzedPlayerId, 'p1');
  assert.equal(buzzState?.phaseEndsAt, 50_000 + BUZZ_WINDOW_DURATION_MS);

  // p1 submits wrong guess -> score drops below zero (-250), step-locked until next snippet
  manager.submitGuess('p1', 0, { id: 1, title: 'Wrong', artistName: 'Nobody' });
  assert.equal(lastMessage('p1')?.type, 'guess_feedback');
  const resumed = manager.getPublicRoomState(room.code);
  assert.equal(resumed?.phase, 'playing');
  assert.equal(resumed?.buzzedPlayerId, null);
  assert.equal(resumed?.players.find((p) => p.id === 'p1')?.roundStatus, 'locked-out');
  assert.equal(resumed?.players.find((p) => p.id === 'p1')?.score, -BUZZ_PENALTY_POINTS);

  // p2 buzzes and wins step 0 -> +1000
  manager.buzzIn('p2', 0);
  manager.submitGuess('p2', 0, { id: 900, title: 'Kesariya 1', artistName: 'Arijit Singh' });
  const won = manager.getPublicRoomState(room.code);
  assert.equal(won?.phase, 'round-reveal');
  assert.equal(won?.players.find((p) => p.id === 'p2')?.score, 1000);

  // Round 2: p2 buzzes wrong -> loses BUZZ_PENALTY_POINTS (250) -> 750, and p1 votes skip -> advances to step 1 and unlocks p2!
  manager.nextRound('p1');
  await new Promise((r) => setTimeout(r, 10));
  manager.markRoundReady('p1', 1);
  manager.markRoundReady('p2', 1);
  manager.buzzIn('p2', 1);
  manager.submitGuess('p2', 1, { id: 2, title: 'Wrong', artistName: 'Nobody' });
  const afterPenalty = manager.getPublicRoomState(room.code);
  assert.equal(afterPenalty?.players.find((p) => p.id === 'p2')?.score, 1000 - BUZZ_PENALTY_POINTS);
  assert.equal(afterPenalty?.players.find((p) => p.id === 'p2')?.roundStatus, 'locked-out');

  // Collective skip: p1 votes skip on step 0; since p2 already acted (missed buzz), advances immediately to step 1 & unlocks p2!
  manager.playerSkip('p1', 1);
  const step1Buzz = manager.getPublicRoomState(room.code);
  assert.equal(step1Buzz?.phase, 'playing');
  assert.equal(step1Buzz?.stepIndex, 1);
  assert.equal(step1Buzz?.players.find((p) => p.id === 'p2')?.roundStatus, 'guessing');

  // p2 can now buzz again on step 1 and solve (+800)
  manager.buzzIn('p2', 1);
  manager.submitGuess('p2', 1, { id: 901, title: 'Kesariya 2', artistName: 'Arijit Singh' });
  const r2Reveal = manager.getPublicRoomState(room.code);
  assert.equal(r2Reveal?.phase, 'round-reveal');
  assert.equal(
    r2Reveal?.players.find((p) => p.id === 'p2')?.score,
    1000 - BUZZ_PENALTY_POINTS + 800,
  );

  manager.destroyRoom(room.code);
});

test('Buzz-in collective vote skip advances step when all active players vote skip', async () => {
  const { manager } = createHarness(createStubResolver(950), () => 60_000);

  const room = manager.createRoom('p1', 'One', {
    mode: 'buzz-in',
    packId: 'all-india',
    packName: 'All India Mix',
    roundCount: 1,
  });
  assert.ok(room);
  manager.joinRoom('p2', room.code, 'Two');

  await manager.startMatch('p1');
  manager.markRoundReady('p1', 0);
  manager.markRoundReady('p2', 0);

  // Only p1 votes skip -> stays on step 0 waiting on p2
  manager.playerSkip('p1', 0);
  const partialSkip = manager.getPublicRoomState(room.code);
  assert.equal(partialSkip?.stepIndex, 0);
  assert.equal(partialSkip?.players.find((p) => p.id === 'p1')?.roundStatus, 'skipped');

  // p2 also votes skip -> immediately advances to step 1 and resets both to guessing
  manager.playerSkip('p2', 0);
  const nextStep = manager.getPublicRoomState(room.code);
  assert.equal(nextStep?.stepIndex, 1);
  assert.equal(nextStep?.players.find((p) => p.id === 'p1')?.roundStatus, 'guessing');
  assert.equal(nextStep?.players.find((p) => p.id === 'p2')?.roundStatus, 'guessing');

  manager.destroyRoom(room.code);
});

test('Custom stepTimerSec (Vote Only / 30s) and buzzTimeSec presets apply on create & lobby update', async () => {
  const { manager } = createHarness(createStubResolver(980), () => 75_000);

  const room = manager.createRoom('p1', 'Host', {
    mode: 'buzz-in',
    packId: 'all-india',
    packName: 'All India Mix',
    roundCount: 1,
    stepTimerSec: 0,
    buzzTimeSec: 20,
  });
  assert.ok(room);
  assert.equal(room.stepTimerSec, 0);
  assert.equal(room.buzzTimeSec, 20);

  // Lobby update adjusts buzzTimeSec to 15
  manager.updateSettings('p1', {
    mode: 'buzz-in',
    packId: 'all-india',
    packName: 'All India Mix',
    roundCount: 1,
    stepTimerSec: 0,
    buzzTimeSec: 15,
  });

  await manager.startMatch('p1');
  manager.markRoundReady('p1', 0);

  const playing = manager.getPublicRoomState(room.code);
  assert.equal(playing?.phase, 'playing');
  assert.equal(playing?.phaseEndsAt, null); // Vote Only has no auto-skip timer
  assert.equal(playing?.buzzTimeSec, 15);

  manager.buzzIn('p1', 0);
  const buzzed = manager.getPublicRoomState(room.code);
  assert.equal(buzzed?.phase, 'buzz-window');
  assert.equal(buzzed?.phaseEndsAt, 75_000 + 15_000);

  manager.destroyRoom(room.code);
});

test('getRoomInvitePreview returns host name and room metadata without leaking tracks', () => {
  const { manager } = createHarness();
  const room = manager.createRoom('host-1', 'Yash', {
    mode: 'buzz-in',
    packId: 'dhh-indie',
    packName: 'Desi Hip Hop',
    roundCount: 10,
    stepTimerSec: 60,
    buzzTimeSec: 25,
  });
  assert.ok(room);

  const preview = manager.getRoomInvitePreview(room.code);
  assert.ok(preview);
  assert.equal(preview.hostName, 'Yash');
  assert.equal(preview.mode, 'buzz-in');
  assert.equal(preview.packName, 'Desi Hip Hop');
  assert.equal(preview.roundCount, 10);
  assert.equal(preview.buzzTimeSec, 25);
  assert.equal(preview.playerCount, 1);
  assert.equal(manager.getRoomInvitePreview('NOPE'), null);

  manager.destroyRoom(room.code);
});

test('Multi-pack room selection persists packIds across create, lobby update, and resolver calls', async () => {
  const resolverCalls: Array<string | string[]> = [];
  const trackingResolver: RoomTrackResolver = async (packIds) => {
    resolverCalls.push(packIds);
    return {
      previewUrl: 'https://audio-ssl.itunes.apple.com/fake-mix.m4a',
      track: {
        id: 555,
        title: 'Tauba Tauba',
        trackName: 'Tauba Tauba',
        artistName: 'Karan Aujla',
        albumName: 'Bad Newz',
        artworkUrl: 'https://example.com/tauba.jpg',
      },
    };
  };

  const { manager } = createHarness(trackingResolver);
  const room = manager.createRoom('host-1', 'Yash', {
    mode: 'classic-sync',
    packId: 'mix',
    packIds: ['desi-pop', 'punjabi'],
    packName: 'Desi Pop & Viral + Punjabi Bangers',
    roundCount: 5,
  });
  assert.ok(room);
  assert.deepEqual(room.packIds, ['desi-pop', 'punjabi']);
  assert.equal(room.packId, 'mix');

  manager.updateSettings('host-1', {
    mode: 'buzz-in',
    packId: 'mix',
    packIds: ['desi-pop', 'punjabi', 'dhh-indie'],
    packName: 'Desi Pop & Viral + Punjabi Bangers +1 more',
    roundCount: 10,
  });

  const updated = manager.getPublicRoomState(room.code);
  assert.deepEqual(updated?.packIds, ['desi-pop', 'punjabi', 'dhh-indie']);
  assert.equal(manager.getRoomInvitePreview(room.code)?.packIds.length, 3);

  await manager.startMatch('host-1');
  assert.deepEqual(resolverCalls[0], ['desi-pop', 'punjabi', 'dhh-indie']);

  manager.destroyRoom(room.code);
});

test('Host Force-Skip advances steps, clears stalled buzz windows, and rejects non-hosts', async () => {
  const { manager, lastMessage } = createHarness(createStubResolver(1200));
  const room = manager.createRoom('host', 'Yash', {
    mode: 'buzz-in',
    packId: 'all-india',
    packName: 'All India Mix',
    roundCount: 5,
    stepTimerSec: 0, // Vote Only
    buzzTimeSec: 25,
  });
  assert.ok(room);
  manager.joinRoom('guest', room.code, 'Aman');

  await manager.startMatch('host');
  manager.markRoundReady('host', 0);
  manager.markRoundReady('guest', 0);
  assert.equal(manager.getPublicRoomState(room.code)?.phase, 'playing');

  // Guest cannot force skip
  manager.hostForceSkip('guest', 0);
  assert.equal(lastMessage('guest')?.type, 'error');
  assert.equal(manager.getPublicRoomState(room.code)?.stepIndex, 0);

  // Guest buzzes in and stalls -> Host Force-Skip cancels buzz window and unlocks step 1
  manager.buzzIn('guest', 0);
  assert.equal(manager.getPublicRoomState(room.code)?.phase, 'buzz-window');
  manager.hostForceSkip('host', 0);

  const afterForce = manager.getPublicRoomState(room.code);
  assert.equal(afterForce?.phase, 'playing');
  assert.equal(afterForce?.stepIndex, 1);
  assert.equal(afterForce?.buzzedPlayerId, null);

  // Advance to final step and force skip -> enters round-reveal
  for (let s = 1; s < 5; s += 1) {
    manager.hostForceSkip('host', 0);
  }
  assert.equal(manager.getPublicRoomState(room.code)?.stepIndex, 5);
  manager.hostForceSkip('host', 0);
  assert.equal(manager.getPublicRoomState(room.code)?.phase, 'round-reveal');

  manager.destroyRoom(room.code);
});

test('Host kickPlayer removes AFK player, notifies them, and immediately unblocks pending votes', async () => {
  const { manager, lastMessage } = createHarness(createStubResolver(1400));
  const room = manager.createRoom('host', 'Yash', {
    mode: 'classic-sync',
    packId: 'all-india',
    packName: 'All India Mix',
    roundCount: 5,
    stepTimerSec: 0,
  });
  assert.ok(room);
  manager.joinRoom('afk', room.code, 'Sleeper');
  const afkSession = lastMessage('afk');
  const afkToken = afkSession?.type === 'session_assigned' ? afkSession.reconnectToken : '';

  await manager.startMatch('host');
  manager.markRoundReady('host', 0);
  // Still loading while waiting on 'afk'; kicking AFK unblocks loading-round immediately
  assert.equal(manager.getPublicRoomState(room.code)?.phase, 'loading-round');

  manager.kickPlayer('host', 'afk');
  const kickedMsg = lastMessage('afk');
  assert.equal(kickedMsg?.type, 'kicked');

  const afterKick = manager.getPublicRoomState(room.code);
  assert.equal(afterKick?.phase, 'playing');
  assert.equal(afterKick?.players.length, 1);

  // Reconnect token from kicked player no longer restores slot while match is in progress
  const rejoinAttempt = manager.joinRoom('afk-new', room.code, 'Sleeper', afkToken);
  assert.equal(rejoinAttempt, null);

  manager.destroyRoom(room.code);
});

test('listPublicRooms exposes open public lobbies only and hides private or active rooms', async () => {
  const { manager } = createHarness(createStubResolver(1600));
  const privateRoom = manager.createRoom('p1', 'HostPriv', {
    mode: 'classic-sync',
    packId: 'all-india',
    packName: 'All India Mix',
    roundCount: 5,
    isPublic: false,
  });
  const publicRoom = manager.createRoom('p2', 'HostPub', {
    mode: 'buzz-in',
    packId: 'punjabi',
    packName: 'Punjabi Bangers',
    roundCount: 10,
    isPublic: true,
  });
  assert.ok(privateRoom && publicRoom);

  let listed = manager.listPublicRooms();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].code, publicRoom.code);
  assert.equal(listed[0].hostName, 'HostPub');
  assert.equal(listed[0].packName, 'Punjabi Bangers');

  // Toggle visibility off -> removed from public list
  manager.updateSettings('p2', {
    mode: 'buzz-in',
    packId: 'punjabi',
    packName: 'Punjabi Bangers',
    roundCount: 10,
    isPublic: false,
  });
  assert.equal(manager.listPublicRooms().length, 0);

  // Toggle back on, start match -> active rooms leave open lobby list
  manager.updateSettings('p2', {
    mode: 'buzz-in',
    packId: 'punjabi',
    packName: 'Punjabi Bangers',
    roundCount: 10,
    isPublic: true,
  });
  assert.equal(manager.listPublicRooms().length, 1);

  await manager.startMatch('p2');
  listed = manager.listPublicRooms();
  assert.equal(listed.length, 0);

  manager.destroyRoom(privateRoom.code);
  manager.destroyRoom(publicRoom.code);
});

test('Multiplayer Artist Blitz: exposes 4 choice labels, locks out misses, scores hits, and reveals cleanly', async () => {
  const artistResolver: RoomTrackResolver = async () => ({
    previewUrl: 'https://audio-ssl.itunes.apple.com/artist-blitz.m4a',
    track: {
      id: 8801,
      title: 'Kesariya',
      trackName: 'Kesariya',
      artistName: 'Arijit Singh',
      albumName: 'Brahmastra',
      artworkUrl: 'https://example.com/art.jpg',
    },
    artistChoices: [
      { label: 'Diljit Dosanjh', isCorrect: false },
      { label: 'Arijit Singh', isCorrect: true },
      { label: 'Badshah', isCorrect: false },
      { label: 'Karan Aujla', isCorrect: false },
    ],
  });

  const { manager, lastMessage } = createHarness(artistResolver, () => 10_000);
  const room = manager.createRoom('p1', 'Host', {
    mode: 'artist-blitz',
    packId: 'all-india',
    packName: 'All India Mix',
    roundCount: 5,
    stepTimerSec: 30,
    snippetOrigin: 'hook',
  });
  assert.ok(room);
  assert.equal(room.snippetOrigin, 'hook');
  manager.joinRoom('p2', room.code, 'Guest');

  await manager.startMatch('p1');
  manager.markRoundReady('p1', 0);
  manager.markRoundReady('p2', 0);

  const playing = manager.getPublicRoomState(room.code);
  assert.equal(playing?.phase, 'playing');
  assert.deepEqual(playing?.artistChoices, [
    'Diljit Dosanjh',
    'Arijit Singh',
    'Badshah',
    'Karan Aujla',
  ]);
  assert.equal(playing?.revealedTrack, null);

  // p2 picks wrong artist -> locked-out; p1 picks right artist -> solved & reveals immediately
  manager.submitArtistChoice('p2', 0, 0);
  assert.equal(lastMessage('p2')?.type, 'guess_feedback');

  manager.submitArtistChoice('p1', 0, 1);
  const revealed = manager.getPublicRoomState(room.code);
  assert.equal(revealed?.phase, 'round-reveal');
  assert.equal(revealed?.revealedTrack?.artistName, 'Arijit Singh');
  const p1Score = revealed?.players.find((p) => p.id === 'p1')?.score ?? 0;
  const p2Score = revealed?.players.find((p) => p.id === 'p2')?.score ?? 0;
  assert.ok(p1Score >= 250);
  assert.equal(p2Score, 0);

  manager.destroyRoom(room.code);
});

test('Multiplayer Song Timeline & Team Battles: anchor sync, spoiler-free placement, balanced teams', async () => {
  const datedResolver: RoomTrackResolver = async () => ({
    previewUrl: 'https://audio-ssl.itunes.apple.com/timeline.m4a',
    track: {
      id: 9901,
      title: '1970s Classic Hit',
      trackName: '1970s Classic Hit',
      artistName: 'Kishore Kumar',
      albumName: 'Amar Prem',
      artworkUrl: 'https://example.com/kk.jpg',
      releaseYear: 1972,
    },
  });

  const { manager, lastMessage } = createHarness(datedResolver);
  const room = manager.createRoom('p1', 'Yash', {
    mode: 'song-timeline',
    packId: 'old-is-gold',
    packName: 'Old is Gold',
    roundCount: 5,
    teamMode: true,
  });
  assert.ok(room);
  assert.equal(room.teamMode, true);
  assert.equal(room.players[0].team, 'cyan');

  const afterP2 = manager.joinRoom('p2', room.code, 'Aman');
  assert.equal(afterP2?.players.find((p) => p.id === 'p2')?.team, 'amber');

  // Switch team in lobby works
  manager.switchTeam('p2', 'cyan');
  assert.equal(
    manager.getPublicRoomState(room.code)?.players.find((p) => p.id === 'p2')?.team,
    'cyan',
  );
  manager.switchTeam('p2', 'amber');

  await manager.startMatch('p1');
  manager.markRoundReady('p1', 0);
  manager.markRoundReady('p2', 0);

  const started = manager.getPublicRoomState(room.code);
  assert.ok(started?.timelineAnchor);
  const anchorYear = started!.timelineAnchor!.releaseYear;

  // Since resolved song is 1972 and anchor is any Indian song >= 1945,
  // place p1 correctly relative to anchorYear and p2 in the opposite slot (unless exact tie).
  const correctSlot = 1972 <= anchorYear ? 0 : 1;
  const wrongSlot = 1972 < anchorYear ? 1 : 0;

  manager.submitTimelineSlot('p1', 0, correctSlot);
  const midRound = manager.getPublicRoomState(room.code);
  assert.equal(midRound?.phase, 'playing'); // still waiting on p2
  assert.equal(midRound?.revealedTrack, null); // no early spoiler!
  assert.equal(lastMessage('p1')?.type, 'guess_feedback');

  manager.submitTimelineSlot('p2', 0, wrongSlot);
  const revealed = manager.getPublicRoomState(room.code);
  assert.equal(revealed?.phase, 'round-reveal');
  assert.equal(revealed?.revealedTrack?.releaseYear, 1972);

  const p1Cards = revealed?.players.find((p) => p.id === 'p1')?.timelineCards ?? [];
  assert.equal(p1Cards.length, 2);
  assert.ok((revealed?.players.find((p) => p.id === 'p1')?.score ?? 0) >= 200);

  manager.destroyRoom(room.code);
});

test('Multiplayer Scale Duel Live: spoiler-free picks, instant start, and reveal scoring', async () => {
  const broadcasts: Array<{ code: string; state: PublicRoomState; recipients: string[] }> = [];
  const directMessages = new Map<string, ServerWsMessage[]>();
  const now = 1_000_000;

  const manager = new RoomManager({
    nowFn: () => now,
    scalePairResolver: async () => ({
      anchor: {
        id: 'IND-population',
        label: '🇮🇳 India',
        subtitle: 'Asia · Capital: New Delhi (2023)',
        deck: 'population',
        metricId: 'population',
        unit: 'people',
        value: 1_438_000_000,
      },
      challenger: {
        id: 'JPN-population',
        label: '🇯🇵 Japan',
        subtitle: 'Asia · Capital: Tokyo (2023)',
        deck: 'population',
        metricId: 'population',
        unit: 'people',
        value: 124_500_000,
      },
    }),
    onRoomUpdate: (code, state, recipients) => {
      broadcasts.push({ code, state, recipients });
    },
    onPlayerMessage: (playerId, msg) => {
      const list = directMessages.get(playerId) ?? [];
      list.push(msg);
      directMessages.set(playerId, list);
    },
  });

  const room = manager.createRoom('p1', 'Yash', {
    mode: 'scale-duel',
    packId: 'population',
    packIds: ['population'],
    packName: 'Population',
    roundCount: 5,
    stepTimerSec: 30,
  });
  assert.ok(room);
  manager.joinRoom('p2', room.code, 'Aman');

  await manager.startMatch('p1');
  const playing = manager.getPublicRoomState(room.code);
  assert.equal(playing?.phase, 'playing');
  assert.equal(playing?.audioUrl, null);
  assert.ok(playing?.scaleRound);
  assert.equal(playing?.scaleRound?.left.value, undefined);
  assert.equal(playing?.scaleRound?.right.value, undefined);
  assert.equal(playing?.scaleRound?.winnerSide, undefined);

  manager.submitScaleChoice('p1', 0, 'left');
  assert.equal(manager.getPublicRoomState(room.code)?.phase, 'playing');

  manager.submitScaleChoice('p2', 0, 'right');
  const revealed = manager.getPublicRoomState(room.code);
  assert.equal(revealed?.phase, 'round-reveal');
  assert.equal(revealed?.scaleRound?.winnerSide, 'left');
  assert.equal(revealed?.scaleRound?.left.value, 1_438_000_000);
  assert.equal(revealed?.scaleRound?.right.value, 124_500_000);
  assert.ok((revealed?.players.find((p) => p.id === 'p1')?.score ?? 0) >= 200);
  assert.equal(revealed?.players.find((p) => p.id === 'p2')?.score ?? 0, 0);

  manager.destroyRoom(room.code);
});

test('Multiplayer Cinema Emoji Live: hidden hint unlocks on skip/step, fuzzy match scores cleanly', async () => {
  const manager = new RoomManager({
    nowFn: () => 2_000_000,
    emojiPuzzleResolver: async () => ({
      id: 'mov-3-idiots',
      title: '3 Idiots',
      aliases: ['three idiots'],
      emojis: '🎓 🛵 🥚 🍼 🔧',
      year: 2009,
      hint: 'Aamir Khan, R. Madhavan & Sharman Joshi at ICE',
      era: 'Bollywood',
    }),
  });

  const room = manager.createRoom('p1', 'Yash', {
    mode: 'emoji-movies',
    packId: 'bollywood',
    packIds: ['bollywood'],
    packName: 'Bollywood',
    roundCount: 5,
    stepTimerSec: 60,
  });
  assert.ok(room);
  manager.joinRoom('p2', room.code, 'Aman');

  await manager.startMatch('p1');
  const playing = manager.getPublicRoomState(room.code);
  assert.equal(playing?.phase, 'playing');
  assert.equal(playing?.emojiRound?.hintUnlocked, false);
  assert.equal(playing?.emojiRound?.hint, undefined);
  assert.equal(playing?.emojiRound?.revealedTitle, undefined);

  // Wrong guess keeps p1 active; voting skip advances both players to Hint step
  manager.submitEmojiGuess('p1', 0, 'PK');
  assert.equal(
    manager.getPublicRoomState(room.code)?.players.find((p) => p.id === 'p1')?.roundStatus,
    'guessing',
  );

  manager.playerSkip('p1', 0);
  manager.playerSkip('p2', 0);
  const hintPhase = manager.getPublicRoomState(room.code);
  assert.equal(hintPhase?.phase, 'playing');
  assert.equal(hintPhase?.stepIndex, 1);
  assert.equal(hintPhase?.emojiRound?.hintUnlocked, true);
  assert.ok(hintPhase?.emojiRound?.hint?.includes('Aamir Khan'));

  manager.submitEmojiGuess('p1', 0, 'three idiots');
  assert.equal(
    manager.getPublicRoomState(room.code)?.players.find((p) => p.id === 'p1')?.roundStatus,
    'solved',
  );
  manager.submitEmojiGuess('p2', 0, '3 idiots');
  const revealed = manager.getPublicRoomState(room.code);
  assert.equal(revealed?.phase, 'round-reveal');
  assert.equal(revealed?.emojiRound?.revealedTitle, '3 Idiots');
  assert.ok((revealed?.players.find((p) => p.id === 'p1')?.score ?? 0) >= 175);

  manager.destroyRoom(room.code);
});
