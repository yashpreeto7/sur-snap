import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ATTEMPT_DURATIONS, type CatalogTrack, type GuessStatus, type SnippetOrigin } from '../../src/types/game.ts';
import {
  BUZZ_TIME_PRESETS,
  MAX_ROOM_PLAYERS,
  MULTIPLAYER_STEP_POINTS,
  STEP_TIMER_PRESETS,
  type EmojiMoviePublicRound,
  type GuessSubmissionCandidate,
  type PlayerRoundStatus,
  type PublicRoomPlayer,
  type PublicRoomState,
  type PublicRoomSummary,
  type RoomInvitePreview,
  type RoomMode,
  type RoomPhase,
  type RoomSettingsInput,
  type RoomTrackInput,
  type ScaleDuelPublicRound,
  type ServerWsMessage,
  type TeamId,
  type TimelineCardItem,
} from '../../src/types/multiplayer.ts';
import {
  evaluateEmojiMovieGuess,
  type EmojiMoviePuzzle,
} from '../../src/utils/arcade/emojiMoviesEngine.ts';
import {
  createInitialScalePair,
  type ScaleDeckId,
  type ScalePair,
} from '../../src/utils/arcade/scaleDuelEngine.ts';
import { buildArtistChoices } from '../../src/utils/artistQuizEngine.ts';
import { evaluateGuess } from '../../src/utils/matching.ts';
import { normalizePackIds } from '../../src/utils/packSelection.ts';
import { evaluateTimelinePlacement, type TimelineTrack } from '../../src/utils/timelineEngine.ts';
import { getWorldScaleItems } from '../arcade/worldScaleHandler.ts';
import {
  pickTimelineAnchorCard,
  resolveNextRoundTrack,
  sanitizeCustomTracks,
  type ResolvedRoundTrack,
  type RoomTrackResolver,
} from './trackResolver.ts';

const EMOJI_MOVIES_CATALOG: EmojiMoviePuzzle[] = JSON.parse(
  readFileSync(new URL('../../src/data/arcade/emoji-movies.json', import.meta.url), 'utf8'),
) as EmojiMoviePuzzle[];

const SCALE_DECK_LABELS: Record<string, string> = {
  population: 'Country Population',
  area: 'Land & Water Area',
  borders: 'Border Neighbors',
};

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOTAL_STEPS = ATTEMPT_DURATIONS.length; // 6

export const LOADING_ROUND_TIMEOUT_MS = 4_000;
export const SYNC_STEP_DURATION_MS = 60_000;
export const RACE_ROUND_DURATION_MS = 60_000;
export const BUZZ_WINDOW_DURATION_MS = 40_000;
export const ROUND_REVEAL_DURATION_MS = 8_000;
export const BUZZ_PENALTY_POINTS = 250;
export const IDLE_ROOM_TTL_MS = 30 * 60_000;

interface InternalPlayer {
  id: string;
  reconnectToken: string;
  name: string;
  score: number;
  isHost: boolean;
  connected: boolean;
  team?: TeamId;
  roundStatus: PlayerRoundStatus;
  attemptIndex: number;
  stepGuessed: boolean;
  roundPointsDelta: number;
  joinedAt: number;
  timelineCards: TimelineCardItem[];
  pendingTimelineCorrect?: boolean;
  pendingScaleSide?: 'left' | 'right' | null;
  pendingScaleSubmittedAt?: number;
}

export interface InternalRoom {
  code: string;
  isPublic: boolean;
  teamMode: boolean;
  snippetOrigin: SnippetOrigin;
  mode: RoomMode;
  packId: string;
  packIds: string[];
  packName: string;
  roundCount: number;
  stepTimerSec: number;
  buzzTimeSec: number;
  totalRounds: number;
  currentRound: number;
  phase: RoomPhase;
  stepIndex: number;
  phaseEndsAt: number | null;
  buzzedPlayerId: string | null;
  remainingStepMs: number;
  roundGeneration: number;
  customTracks: RoomTrackInput[];
  usedTrackKeys: Set<string>;
  currentRoundData: ResolvedRoundTrack | null;
  lastRevealedTrack: ResolvedRoundTrack['track'] | null;
  timelineAnchor: TimelineCardItem | null;
  currentScalePair: ScalePair | null;
  currentEmojiPuzzle: EmojiMoviePuzzle | null;
  notice: string | null;
  players: Map<string, InternalPlayer>;
  activeTimer: ReturnType<typeof setTimeout> | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
}

export type ScalePairResolver = (
  packIds: string[],
  usedKeys: Set<string>,
) => Promise<ScalePair | null>;

export type EmojiPuzzleResolver = (
  packIds: string[],
  usedKeys: Set<string>,
) => Promise<EmojiMoviePuzzle | null>;

export interface RoomManagerOptions {
  nowFn?: () => number;
  trackResolver?: RoomTrackResolver;
  scalePairResolver?: ScalePairResolver;
  emojiPuzzleResolver?: EmojiPuzzleResolver;
  onRoomUpdate?: (roomCode: string, state: PublicRoomState, recipientPlayerIds: string[]) => void;
  onPlayerMessage?: (playerId: string, message: ServerWsMessage) => void;
}

function sanitizeNickname(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 20);
}

function clampRoundCount(raw: number): number {
  if (!Number.isFinite(raw)) return 10;
  return Math.max(1, Math.min(15, Math.round(raw)));
}

function normalizeMode(raw: string): RoomMode {
  if (
    raw === 'speed-race' ||
    raw === 'buzz-in' ||
    raw === 'artist-blitz' ||
    raw === 'song-timeline' ||
    raw === 'scale-duel' ||
    raw === 'emoji-movies'
  ) {
    return raw;
  }
  return 'classic-sync';
}

function isArcadeMode(mode: RoomMode): boolean {
  return mode === 'scale-duel' || mode === 'emoji-movies';
}

async function defaultScalePairResolver(
  packIds: string[],
  usedKeys: Set<string>,
): Promise<ScalePair | null> {
  try {
    const items = await getWorldScaleItems();
    const firstPack = packIds[0] ?? 'all';
    const deck: ScaleDeckId =
      firstPack === 'population' || firstPack === 'area' || firstPack === 'borders'
        ? firstPack
        : 'all';
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const pair = createInitialScalePair(items, deck);
      if (!pair) return null;
      const key = `scale:${[pair.anchor.id, pair.challenger.id].sort().join('::')}`;
      if (!usedKeys.has(key) || attempt >= 20) {
        usedKeys.add(key);
        return pair;
      }
    }
    return createInitialScalePair(items, deck);
  } catch {
    return null;
  }
}

async function defaultEmojiPuzzleResolver(
  packIds: string[],
  usedKeys: Set<string>,
): Promise<EmojiMoviePuzzle | null> {
  const firstPack = packIds[0] ?? 'all';
  const scoped = EMOJI_MOVIES_CATALOG.filter((item) => {
    if (firstPack === 'bollywood') return item.era.toLowerCase() === 'bollywood';
    if (firstPack === 'global') return item.era.toLowerCase() !== 'bollywood';
    return true;
  });
  const pool = scoped.length > 0 ? scoped : EMOJI_MOVIES_CATALOG;
  if (pool.length === 0) return null;

  const unused = pool.filter((item) => !usedKeys.has(`emoji:${item.id}`));
  const candidates = unused.length > 0 ? unused : pool;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  if (!chosen) return null;
  usedKeys.add(`emoji:${chosen.id}`);
  return chosen;
}

function normalizeSnippetOrigin(raw?: string): SnippetOrigin {
  return raw === 'hook' ? 'hook' : 'intro';
}

function assignBalancedTeam(room: InternalRoom): TeamId {
  let cyanCount = 0;
  let amberCount = 0;
  for (const p of room.players.values()) {
    if (!p.connected) continue;
    if (p.team === 'amber') amberCount += 1;
    else if (p.team === 'cyan') cyanCount += 1;
  }
  return cyanCount <= amberCount ? 'cyan' : 'amber';
}

function normalizeStepTimerSec(raw?: number): number {
  if (typeof raw === 'number' && STEP_TIMER_PRESETS.includes(raw as (typeof STEP_TIMER_PRESETS)[number])) {
    return raw;
  }
  return 60;
}

function normalizeBuzzTimeSec(raw?: number): number {
  if (typeof raw === 'number' && BUZZ_TIME_PRESETS.includes(raw as (typeof BUZZ_TIME_PRESETS)[number])) {
    return raw;
  }
  return 40;
}

function formatCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function buildPublicState(room: InternalRoom, now: number): PublicRoomState {
  const showRevealed = room.phase === 'round-reveal' || room.phase === 'finished';
  const players: PublicRoomPlayer[] = [...room.players.values()].map((p) => ({
    id: p.id,
    name: p.name,
    score: p.score,
    isHost: p.isHost,
    connected: p.connected,
    team: room.teamMode ? p.team ?? 'cyan' : undefined,
    roundStatus: p.roundStatus,
    attemptIndex: p.attemptIndex,
    roundPointsDelta: p.roundPointsDelta,
    timelineCards: room.mode === 'song-timeline' ? p.timelineCards : undefined,
  }));

  const audioUrl =
    room.currentRoundData && room.phase !== 'lobby' && room.phase !== 'finished'
      ? `/api/rooms/${room.code}/audio/${room.currentRound}?g=${room.roundGeneration}`
      : null;

  const artistChoices =
    room.mode === 'artist-blitz' &&
    room.currentRoundData?.artistChoices &&
    room.phase !== 'lobby' &&
    room.phase !== 'finished'
      ? room.currentRoundData.artistChoices.map((c) => c.label)
      : null;

  let scaleRound: ScaleDuelPublicRound | null = null;
  if (
    room.mode === 'scale-duel' &&
    room.currentScalePair &&
    room.phase !== 'lobby' &&
    room.phase !== 'finished'
  ) {
    const { anchor, challenger } = room.currentScalePair;
    const winnerSide: 'left' | 'right' | 'tie' =
      anchor.value === challenger.value
        ? 'tie'
        : anchor.value > challenger.value
          ? 'left'
          : 'right';
    scaleRound = {
      metricId: anchor.metricId,
      unit: anchor.unit,
      deckLabel: SCALE_DECK_LABELS[anchor.deck] ?? 'World Stat Duel',
      left: {
        id: anchor.id,
        label: anchor.label,
        subtitle: anchor.subtitle,
        value: showRevealed ? anchor.value : undefined,
      },
      right: {
        id: challenger.id,
        label: challenger.label,
        subtitle: challenger.subtitle,
        value: showRevealed ? challenger.value : undefined,
      },
      winnerSide: showRevealed ? winnerSide : undefined,
    };
  }

  let emojiRound: EmojiMoviePublicRound | null = null;
  if (
    room.mode === 'emoji-movies' &&
    room.currentEmojiPuzzle &&
    room.phase !== 'lobby' &&
    room.phase !== 'finished'
  ) {
    const hintUnlocked = room.stepIndex >= 1 || showRevealed;
    emojiRound = {
      id: room.currentEmojiPuzzle.id,
      emojis: room.currentEmojiPuzzle.emojis,
      era: room.currentEmojiPuzzle.era,
      year: room.currentEmojiPuzzle.year,
      hintUnlocked,
      hint: hintUnlocked ? room.currentEmojiPuzzle.hint : undefined,
      revealedTitle: showRevealed ? room.currentEmojiPuzzle.title : undefined,
    };
  }

  return {
    code: room.code,
    isPublic: room.isPublic,
    teamMode: room.teamMode,
    snippetOrigin: room.snippetOrigin,
    mode: room.mode,
    packId: room.packId,
    packIds: room.packIds,
    packName: room.packName,
    roundCount: room.roundCount,
    stepTimerSec: room.stepTimerSec,
    buzzTimeSec: room.buzzTimeSec,
    currentRound: room.currentRound,
    totalRounds: room.totalRounds,
    phase: room.phase,
    stepIndex: room.stepIndex,
    phaseEndsAt: room.phaseEndsAt,
    serverNow: now,
    audioUrl,
    buzzedPlayerId: room.buzzedPlayerId,
    artistChoices,
    timelineAnchor: room.mode === 'song-timeline' ? room.timelineAnchor : null,
    scaleRound,
    emojiRound,
    players,
    revealedTrack: showRevealed ? room.lastRevealedTrack : null,
    notice: room.notice,
  };
}

export class RoomManager {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly playerRoomIndex = new Map<string, string>();
  private readonly nowFn: () => number;
  private readonly trackResolver: RoomTrackResolver;
  private readonly scalePairResolver: ScalePairResolver;
  private readonly emojiPuzzleResolver: EmojiPuzzleResolver;
  private readonly onRoomUpdate?: (
    roomCode: string,
    state: PublicRoomState,
    recipientPlayerIds: string[],
  ) => void;
  private readonly onPlayerMessage?: (playerId: string, message: ServerWsMessage) => void;

  constructor(options: RoomManagerOptions = {}) {
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.trackResolver = options.trackResolver ?? resolveNextRoundTrack;
    this.scalePairResolver = options.scalePairResolver ?? defaultScalePairResolver;
    this.emojiPuzzleResolver = options.emojiPuzzleResolver ?? defaultEmojiPuzzleResolver;
    this.onRoomUpdate = options.onRoomUpdate;
    this.onPlayerMessage = options.onPlayerMessage;
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  getPublicRoomState(code: string): PublicRoomState | null {
    const room = this.rooms.get(formatCode(code));
    return room ? buildPublicState(room, this.nowFn()) : null;
  }

  getRoomInvitePreview(code: string): RoomInvitePreview | null {
    const room = this.rooms.get(formatCode(code));
    if (!room) return null;
    const connected = [...room.players.values()].filter((p) => p.connected);
    const host = connected.find((p) => p.isHost) ?? [...room.players.values()][0];
    return {
      code: room.code,
      hostName: host?.name ?? 'Host',
      mode: room.mode,
      teamMode: room.teamMode,
      snippetOrigin: room.snippetOrigin,
      packId: room.packId,
      packIds: room.packIds,
      packName: room.packName,
      roundCount: room.roundCount,
      stepTimerSec: room.stepTimerSec,
      buzzTimeSec: room.buzzTimeSec,
      playerCount: connected.length,
      phase: room.phase,
    };
  }

  getRoundAudioUrl(code: string, roundIndex: number): string | null {
    const room = this.rooms.get(formatCode(code));
    if (!room || room.currentRound !== roundIndex || !room.currentRoundData) {
      return null;
    }
    if (
      room.phase !== 'loading-round' &&
      room.phase !== 'playing' &&
      room.phase !== 'buzz-window' &&
      room.phase !== 'round-reveal'
    ) {
      return null;
    }
    return room.currentRoundData.previewUrl;
  }

  getRoomCustomTracks(code: string): RoomTrackInput[] {
    const room = this.rooms.get(formatCode(code));
    return room ? room.customTracks : [];
  }

  getPlayerRoomCode(playerId: string): string | undefined {
    return this.playerRoomIndex.get(playerId);
  }

  listPublicRooms(limit = 25): PublicRoomSummary[] {
    const open: PublicRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (!room.isPublic || room.phase !== 'lobby') continue;
      const connected = [...room.players.values()].filter((p) => p.connected);
      if (connected.length === 0 || connected.length >= MAX_ROOM_PLAYERS) continue;
      const host = connected.find((p) => p.isHost) ?? connected[0];
      open.push({
        code: room.code,
        hostName: host?.name ?? 'Host',
        mode: room.mode,
        teamMode: room.teamMode,
        packName: room.packName,
        roundCount: room.roundCount,
        playerCount: connected.length,
        maxPlayers: MAX_ROOM_PLAYERS,
        phase: room.phase,
      });
    }
    open.sort((a, b) => b.playerCount - a.playerCount || a.code.localeCompare(b.code));
    return open.slice(0, limit);
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      let code = '';
      for (let i = 0; i < 4; i += 1) {
        const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
        code += ROOM_CODE_ALPHABET[idx];
      }
      if (!this.rooms.has(code)) return code;
    }
    return randomBytes(3).toString('hex').toUpperCase().slice(0, 6);
  }

  private clearActiveTimer(room: InternalRoom): void {
    if (room.activeTimer !== null) {
      clearTimeout(room.activeTimer);
      room.activeTimer = null;
    }
  }

  private touchIdleTimer(room: InternalRoom): void {
    if (room.idleTimer !== null) {
      clearTimeout(room.idleTimer);
    }
    room.idleTimer = setTimeout(() => {
      this.destroyRoom(room.code);
    }, IDLE_ROOM_TTL_MS);
  }

  destroyRoom(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    this.clearActiveTimer(room);
    if (room.idleTimer !== null) {
      clearTimeout(room.idleTimer);
      room.idleTimer = null;
    }
    for (const playerId of room.players.keys()) {
      if (this.playerRoomIndex.get(playerId) === code) {
        this.playerRoomIndex.delete(playerId);
      }
    }
    this.rooms.delete(code);
  }

  private sendDirect(playerId: string, msg: ServerWsMessage): void {
    this.onPlayerMessage?.(playerId, msg);
  }

  private broadcastRoom(room: InternalRoom): void {
    if (!this.onRoomUpdate) return;
    const state = buildPublicState(room, this.nowFn());
    const recipients = [...room.players.values()].filter((p) => p.connected).map((p) => p.id);
    this.onRoomUpdate(room.code, state, recipients);
  }

  private sendError(playerId: string, code: string, message: string): void {
    this.sendDirect(playerId, { type: 'error', code, message });
  }

  createRoom(
    playerId: string,
    nicknameRaw: string,
    settings: RoomSettingsInput,
    customTracks?: RoomTrackInput[],
  ): PublicRoomState | null {
    const nickname = sanitizeNickname(nicknameRaw);
    if (!nickname) {
      this.sendError(playerId, 'INVALID_NAME', 'Enter a nickname (1–20 characters).');
      return null;
    }

    // Leave any prior room cleanly before creating another
    this.leaveRoom(playerId);

    const code = this.generateRoomCode();
    const token = randomBytes(16).toString('hex');
    const now = this.nowFn();
    const sanitizedCustom = sanitizeCustomTracks(customTracks);
    const rawPackIds =
      Array.isArray(settings.packIds) && settings.packIds.length > 0
        ? settings.packIds
        : [typeof settings.packId === 'string' && settings.packId ? settings.packId : 'all-india'];
    const packIds = normalizePackIds(rawPackIds);
    const packId = packIds.length === 1 ? packIds[0] : 'mix';
    const packName =
      typeof settings.packName === 'string' && settings.packName.trim()
        ? settings.packName.trim().slice(0, 80)
        : 'All India Mix';

    const stepTimerSec = normalizeStepTimerSec(settings.stepTimerSec);
    const buzzTimeSec = normalizeBuzzTimeSec(settings.buzzTimeSec);

    const room: InternalRoom = {
      code,
      isPublic: Boolean(settings.isPublic),
      teamMode: Boolean(settings.teamMode),
      snippetOrigin: normalizeSnippetOrigin(settings.snippetOrigin),
      mode: normalizeMode(settings.mode),
      packId,
      packIds,
      packName,
      roundCount: clampRoundCount(settings.roundCount),
      stepTimerSec,
      buzzTimeSec,
      totalRounds: clampRoundCount(settings.roundCount),
      currentRound: 0,
      phase: 'lobby',
      stepIndex: 0,
      phaseEndsAt: null,
      buzzedPlayerId: null,
      remainingStepMs: stepTimerSec * 1000,
      roundGeneration: 0,
      customTracks: sanitizedCustom,
      usedTrackKeys: new Set<string>(),
      currentRoundData: null,
      lastRevealedTrack: null,
      timelineAnchor: null,
      currentScalePair: null,
      currentEmojiPuzzle: null,
      notice: null,
      players: new Map(),
      activeTimer: null,
      idleTimer: null,
    };

    room.players.set(playerId, {
      id: playerId,
      reconnectToken: token,
      name: nickname,
      score: 0,
      isHost: true,
      connected: true,
      team: 'cyan',
      roundStatus: 'idle',
      attemptIndex: 0,
      stepGuessed: false,
      roundPointsDelta: 0,
      joinedAt: now,
      timelineCards: [],
    });

    this.rooms.set(code, room);
    this.playerRoomIndex.set(playerId, code);
    this.touchIdleTimer(room);

    this.sendDirect(playerId, {
      type: 'session_assigned',
      roomCode: code,
      playerId,
      reconnectToken: token,
    });
    this.broadcastRoom(room);
    return buildPublicState(room, now);
  }

  joinRoom(
    playerId: string,
    codeRaw: string,
    nicknameRaw: string,
    reconnectToken?: string,
  ): PublicRoomState | null {
    const code = formatCode(codeRaw);
    const room = this.rooms.get(code);
    if (!room) {
      this.sendError(playerId, 'ROOM_NOT_FOUND', `Room "${code || codeRaw}" was not found.`);
      return null;
    }

    const now = this.nowFn();
    this.touchIdleTimer(room);

    // Reconnect existing slot when matching token is supplied
    if (reconnectToken) {
      const existing = [...room.players.values()].find((p) => p.reconnectToken === reconnectToken);
      if (existing) {
        this.leaveRoom(playerId);
        if (existing.id !== playerId) {
          room.players.delete(existing.id);
          this.playerRoomIndex.delete(existing.id);
          if (room.buzzedPlayerId === existing.id) {
            room.buzzedPlayerId = playerId;
          }
          existing.id = playerId;
        }
        existing.connected = true;
        room.players.set(playerId, existing);
        this.playerRoomIndex.set(playerId, code);

        this.sendDirect(playerId, {
          type: 'session_assigned',
          roomCode: code,
          playerId,
          reconnectToken: existing.reconnectToken,
        });
        this.broadcastRoom(room);
        return buildPublicState(room, now);
      }
    }

    const nickname = sanitizeNickname(nicknameRaw);
    if (!nickname) {
      this.sendError(playerId, 'INVALID_NAME', 'Enter a nickname (1–20 characters).');
      return null;
    }

    if (room.phase !== 'lobby') {
      this.sendError(
        playerId,
        'MATCH_IN_PROGRESS',
        'This match has already started. Wait for the next lobby or ask the host.',
      );
      return null;
    }

    const connectedCount = [...room.players.values()].filter((p) => p.connected).length;
    if (connectedCount >= MAX_ROOM_PLAYERS) {
      this.sendError(playerId, 'ROOM_FULL', `Room is full (max ${MAX_ROOM_PLAYERS} players).`);
      return null;
    }

    const duplicate = [...room.players.values()].some(
      (p) => p.connected && p.name.toLowerCase() === nickname.toLowerCase(),
    );
    if (duplicate) {
      this.sendError(
        playerId,
        'DUPLICATE_NAME',
        `Nickname "${nickname}" is already taken in this room.`,
      );
      return null;
    }

    this.leaveRoom(playerId);

    const token = randomBytes(16).toString('hex');
    const hasConnectedHost = [...room.players.values()].some((p) => p.connected && p.isHost);
    room.players.set(playerId, {
      id: playerId,
      reconnectToken: token,
      name: nickname,
      score: 0,
      isHost: !hasConnectedHost,
      connected: true,
      team: assignBalancedTeam(room),
      roundStatus: 'idle',
      attemptIndex: 0,
      stepGuessed: false,
      roundPointsDelta: 0,
      joinedAt: now,
      timelineCards: [],
    });

    this.playerRoomIndex.set(playerId, code);
    this.sendDirect(playerId, {
      type: 'session_assigned',
      roomCode: code,
      playerId,
      reconnectToken: token,
    });
    this.broadcastRoom(room);
    return buildPublicState(room, now);
  }

  updateSettings(
    playerId: string,
    settings: RoomSettingsInput,
    customTracks?: RoomTrackInput[],
  ): void {
    const room = this.requireHostInPhase(playerId, ['lobby']);
    if (!room) return;

    room.mode = normalizeMode(settings.mode);
    if (Array.isArray(settings.packIds) && settings.packIds.length > 0) {
      room.packIds = normalizePackIds(settings.packIds);
      room.packId = room.packIds.length === 1 ? room.packIds[0] : 'mix';
    } else if (typeof settings.packId === 'string' && settings.packId) {
      room.packIds = normalizePackIds([settings.packId]);
      room.packId = room.packIds[0];
    }
    room.packName =
      typeof settings.packName === 'string' && settings.packName.trim()
        ? settings.packName.trim().slice(0, 80)
        : room.packName;
    room.roundCount = clampRoundCount(settings.roundCount);
    if (settings.stepTimerSec !== undefined) {
      room.stepTimerSec = normalizeStepTimerSec(settings.stepTimerSec);
    }
    if (settings.buzzTimeSec !== undefined) {
      room.buzzTimeSec = normalizeBuzzTimeSec(settings.buzzTimeSec);
    }
    if (settings.isPublic !== undefined) {
      room.isPublic = Boolean(settings.isPublic);
    }
    if (settings.teamMode !== undefined) {
      room.teamMode = Boolean(settings.teamMode);
      if (room.teamMode) {
        for (const p of room.players.values()) {
          if (!p.team) {
            p.team = assignBalancedTeam(room);
          }
        }
      }
    }
    if (settings.snippetOrigin !== undefined) {
      room.snippetOrigin = normalizeSnippetOrigin(settings.snippetOrigin);
    }
    if (customTracks !== undefined) {
      room.customTracks = sanitizeCustomTracks(customTracks);
    }
    this.touchIdleTimer(room);
    this.broadcastRoom(room);
  }

  async startMatch(playerId: string): Promise<void> {
    const room = this.requireHostInPhase(playerId, ['lobby']);
    if (!room) return;

    // Remove disconnected ghost players when starting a fresh match
    for (const [id, player] of room.players.entries()) {
      if (!player.connected) {
        room.players.delete(id);
        this.playerRoomIndex.delete(id);
      } else {
        player.score = 0;
        player.roundStatus = 'idle';
        player.attemptIndex = 0;
        player.stepGuessed = false;
        player.roundPointsDelta = 0;
      }
    }

    if (room.players.size === 0) return;

    room.usedTrackKeys.clear();
    room.lastRevealedTrack = null;
    room.notice = null;
    room.currentRound = 0;

    if (room.mode === 'song-timeline') {
      const anchor = pickTimelineAnchorCard(room.packIds, room.customTracks, room.usedTrackKeys);
      room.timelineAnchor = anchor;
      for (const player of room.players.values()) {
        player.timelineCards = [anchor];
        player.pendingTimelineCorrect = undefined;
      }
    } else {
      room.timelineAnchor = null;
      for (const player of room.players.values()) {
        player.timelineCards = [];
        player.pendingTimelineCorrect = undefined;
      }
    }

    const hasBuiltinPack = room.packIds.some((id) => !id.startsWith('custom:'));
    const onlyCustom = !isArcadeMode(room.mode) && room.packIds.length > 0 && !hasBuiltinPack;
    const availableCustomCount = onlyCustom ? room.customTracks.length : room.roundCount;
    room.totalRounds = Math.max(1, Math.min(room.roundCount, availableCustomCount || room.roundCount));

    await this.beginRound(room, 0);
  }

  switchTeam(playerId: string, team: TeamId): void {
    if (team !== 'cyan' && team !== 'amber') return;
    const room = this.getRoomForPlayer(playerId);
    if (!room || room.phase !== 'lobby' || !room.teamMode) return;
    const player = room.players.get(playerId);
    if (!player || !player.connected) return;
    player.team = team;
    this.touchIdleTimer(room);
    this.broadcastRoom(room);
  }

  markRoundReady(playerId: string, roundIndex: number): void {
    const room = this.getRoomForPlayer(playerId);
    if (!room || room.phase !== 'loading-round' || room.currentRound !== roundIndex) return;
    if (!room.currentRoundData) return;

    const player = room.players.get(playerId);
    if (!player || !player.connected) return;

    if (player.roundStatus !== 'ready') {
      player.roundStatus = 'ready';
      this.broadcastRoom(room);
    }

    const allReady = [...room.players.values()]
      .filter((p) => p.connected)
      .every((p) => p.roundStatus === 'ready');

    if (allReady) {
      this.enterPlayingPhase(room);
    }
  }

  submitGuess(playerId: string, roundIndex: number, candidate: GuessSubmissionCandidate): void {
    const room = this.getRoomForPlayer(playerId);
    if (!room || room.currentRound !== roundIndex || !room.currentRoundData) return;
    const player = room.players.get(playerId);
    if (!player || !player.connected) return;

    if (player.roundStatus === 'solved' || player.roundStatus === 'locked-out') return;

    if (room.mode === 'buzz-in') {
      if (room.phase !== 'buzz-window' || room.buzzedPlayerId !== playerId) {
        this.sendError(playerId, 'NOT_BUZZED', 'Buzz in first before submitting a guess.');
        return;
      }
    } else if (room.phase !== 'playing') {
      return;
    }

    if (room.mode === 'classic-sync' && player.stepGuessed) {
      this.sendError(playerId, 'ALREADY_GUESSED_STEP', 'Wait for the next snippet length.');
      return;
    }

    if (room.mode === 'speed-race' && player.attemptIndex >= TOTAL_STEPS) {
      return;
    }

    this.touchIdleTimer(room);

    const status: GuessStatus = evaluateGuess(
      {
        id: candidate.id,
        title: candidate.title,
        trackName: candidate.trackName,
        artistName: candidate.artistName,
      },
      room.currentRoundData.track,
    );

    const now = this.nowFn();

    if (status === 'correct') {
      const pointsAwarded = this.calculateRoundPoints(room, player, now);
      player.score += pointsAwarded;
      player.roundPointsDelta += pointsAwarded;
      player.roundStatus = 'solved';
      player.stepGuessed = true;

      this.sendDirect(playerId, {
        type: 'guess_feedback',
        roundIndex,
        status: 'correct',
        message: `Locked in! +${pointsAwarded} pts`,
        pointsAwarded,
      });

      if (room.mode === 'buzz-in') {
        room.buzzedPlayerId = null;
        this.enterRoundReveal(room);
        return;
      }

      if (room.mode === 'classic-sync') {
        const connectedPlayers = [...room.players.values()].filter((p) => p.connected);
        if (connectedPlayers.every((p) => p.roundStatus === 'solved')) {
          this.enterRoundReveal(room);
          return;
        }
        this.maybeAdvanceSyncStep(room);
        return;
      }

      // speed-race
      this.checkRaceCompletion(room);
      return;
    }

    // Wrong or artist-match
    if (room.mode === 'buzz-in') {
      const penalty = BUZZ_PENALTY_POINTS;
      player.score -= penalty;
      player.roundPointsDelta -= penalty;
      player.roundStatus = 'locked-out';
      player.stepGuessed = true;

      this.sendDirect(playerId, {
        type: 'guess_feedback',
        roundIndex,
        status,
        message:
          status === 'artist-match'
            ? `Right artist, wrong song (-${penalty} pts). Unlocked on next snippet.`
            : `Wrong buzz (-${penalty} pts). Unlocked on next snippet.`,
        pointsAwarded: -penalty,
        lockedOut: true,
      });

      this.resumeAfterFailedBuzz(room);
      return;
    }

    player.roundStatus = status;
    player.stepGuessed = true;

    if (room.mode === 'classic-sync') {
      this.sendDirect(playerId, {
        type: 'guess_feedback',
        roundIndex,
        status,
        message:
          status === 'artist-match'
            ? 'Right artist, wrong song! Try again on the next snippet.'
            : 'Miss. Listen closely on the next snippet.',
        pointsAwarded: 0,
      });
      this.maybeAdvanceSyncStep(room);
      return;
    }

    // speed-race
    player.attemptIndex += 1;
    if (player.attemptIndex >= TOTAL_STEPS) {
      player.roundStatus = status;
    }
    this.sendDirect(playerId, {
      type: 'guess_feedback',
      roundIndex,
      status,
      message:
        status === 'artist-match'
          ? 'Right artist, wrong song!'
          : player.attemptIndex >= TOTAL_STEPS
            ? 'Out of attempts for this round.'
            : 'Miss. Unlocked the next snippet.',
      pointsAwarded: 0,
    });
    this.checkRaceCompletion(room);
  }

  submitArtistChoice(playerId: string, roundIndex: number, choiceIndex: number): void {
    const room = this.getRoomForPlayer(playerId);
    if (
      !room ||
      room.mode !== 'artist-blitz' ||
      room.phase !== 'playing' ||
      room.currentRound !== roundIndex ||
      !room.currentRoundData
    ) {
      return;
    }

    const player = room.players.get(playerId);
    if (!player || !player.connected || player.roundStatus !== 'guessing') return;

    const choices = room.currentRoundData.artistChoices ?? [];
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= choices.length) {
      return;
    }

    this.touchIdleTimer(room);
    const picked = choices[choiceIndex];
    const now = this.nowFn();

    if (picked.isCorrect) {
      const base = room.stepIndex === 0 ? 250 : 150;
      const speedBonus =
        room.stepTimerSec > 0 && room.phaseEndsAt
          ? Math.round(
              Math.max(0, Math.min(1, (room.phaseEndsAt - now) / (room.stepTimerSec * 1000))) * 75,
            )
          : 0;
      const pts = base + speedBonus;
      player.score += pts;
      player.roundPointsDelta = pts;
      player.roundStatus = 'solved';
      player.stepGuessed = true;

      this.sendDirect(playerId, {
        type: 'guess_feedback',
        roundIndex,
        status: 'correct',
        message: `Spot on! +${pts} pts`,
        pointsAwarded: pts,
      });
    } else {
      player.roundStatus = 'locked-out';
      player.stepGuessed = true;

      this.sendDirect(playerId, {
        type: 'guess_feedback',
        roundIndex,
        status: 'wrong',
        message: `Wrong artist (${picked.label}). Waiting for reveal.`,
        pointsAwarded: 0,
        lockedOut: true,
      });
    }

    this.checkArtistBlitzCompletionOrAdvance(room);
  }

  submitTimelineSlot(playerId: string, roundIndex: number, slotIndex: number): void {
    const room = this.getRoomForPlayer(playerId);
    if (
      !room ||
      room.mode !== 'song-timeline' ||
      room.phase !== 'playing' ||
      room.currentRound !== roundIndex ||
      !room.currentRoundData
    ) {
      return;
    }

    const player = room.players.get(playerId);
    if (!player || !player.connected || player.pendingTimelineCorrect !== undefined) return;
    if (!Number.isInteger(slotIndex) || slotIndex < 0) return;

    this.touchIdleTimer(room);

    const mysteryTrack: TimelineTrack = {
      id: room.currentRoundData.track.id,
      title: room.currentRoundData.track.title,
      trackName: room.currentRoundData.track.trackName,
      artistName: room.currentRoundData.track.artistName,
      albumName: room.currentRoundData.track.albumName,
      artworkUrl: room.currentRoundData.track.artworkUrl,
      category: 'modern-bollywood',
      releaseYear: room.currentRoundData.track.releaseYear ?? 2015,
    };

    const currentTimeline: TimelineTrack[] = player.timelineCards.map((c) => ({
      ...c,
      trackName: c.title,
      albumName: '',
      category: 'modern-bollywood',
    }));

    const result = evaluateTimelinePlacement(currentTimeline, mysteryTrack, slotIndex);
    player.pendingTimelineCorrect = result.correct;
    player.stepGuessed = true;
    player.roundStatus = 'ready';

    this.sendDirect(playerId, {
      type: 'guess_feedback',
      roundIndex,
      status: 'skipped',
      message: 'Placement locked! Waiting on other players before reveal...',
      pointsAwarded: 0,
    });

    this.checkTimelineCompletion(room);
  }

  submitScaleChoice(playerId: string, roundIndex: number, side: 'left' | 'right'): void {
    const room = this.getRoomForPlayer(playerId);
    if (
      !room ||
      room.mode !== 'scale-duel' ||
      room.phase !== 'playing' ||
      room.currentRound !== roundIndex ||
      !room.currentScalePair
    ) {
      return;
    }

    const player = room.players.get(playerId);
    if (!player || !player.connected || player.pendingScaleSide !== undefined) return;

    this.touchIdleTimer(room);
    player.pendingScaleSide = side;
    player.pendingScaleSubmittedAt = this.nowFn();
    player.stepGuessed = true;
    player.roundStatus = 'ready';

    this.sendDirect(playerId, {
      type: 'guess_feedback',
      roundIndex,
      status: 'skipped',
      message: 'Pick locked! Waiting on other players before reveal...',
      pointsAwarded: 0,
    });

    this.checkScaleDuelCompletion(room);
  }

  submitEmojiGuess(playerId: string, roundIndex: number, guessRaw: string): void {
    const room = this.getRoomForPlayer(playerId);
    if (
      !room ||
      room.mode !== 'emoji-movies' ||
      room.phase !== 'playing' ||
      room.currentRound !== roundIndex ||
      !room.currentEmojiPuzzle
    ) {
      return;
    }

    const player = room.players.get(playerId);
    if (!player || !player.connected) return;
    if (player.roundStatus === 'solved' || player.roundStatus === 'locked-out') return;

    this.touchIdleTimer(room);
    const now = this.nowFn();
    const isCorrect = evaluateEmojiMovieGuess(guessRaw, room.currentEmojiPuzzle);

    if (isCorrect) {
      const base = room.stepIndex === 0 ? 300 : 175;
      const speedBonus =
        room.stepTimerSec > 0 && room.phaseEndsAt
          ? Math.round(
              Math.max(0, Math.min(1, (room.phaseEndsAt - now) / (room.stepTimerSec * 1000))) * 75,
            )
          : 0;
      const pts = base + speedBonus;
      player.score += pts;
      player.roundPointsDelta = pts;
      player.roundStatus = 'solved';
      player.stepGuessed = true;

      this.sendDirect(playerId, {
        type: 'guess_feedback',
        roundIndex,
        status: 'correct',
        message: `Spot on! +${pts} pts`,
        pointsAwarded: pts,
      });

      const connectedPlayers = [...room.players.values()].filter((p) => p.connected);
      if (connectedPlayers.every((p) => p.roundStatus === 'solved')) {
        this.enterRoundReveal(room);
        return;
      }
      this.broadcastRoom(room);
      return;
    }

    this.sendDirect(playerId, {
      type: 'guess_feedback',
      roundIndex,
      status: 'wrong',
      message:
        room.stepIndex === 0
          ? 'Not quite! Keep guessing or tap Skip to vote for a Hint.'
          : 'Not quite! Try another title.',
      pointsAwarded: 0,
    });
  }

  playerSkip(playerId: string, roundIndex: number): void {
    const room = this.getRoomForPlayer(playerId);
    if (!room || room.currentRound !== roundIndex || room.phase !== 'playing') return;
    const player = room.players.get(playerId);
    if (!player || !player.connected) return;
    if (player.roundStatus === 'solved' || player.roundStatus === 'locked-out') return;

    this.touchIdleTimer(room);

    if (room.mode === 'classic-sync' || room.mode === 'buzz-in' || room.mode === 'artist-blitz') {
      if (player.stepGuessed) return;
      player.stepGuessed = true;
      player.roundStatus = 'skipped';
      this.maybeAdvanceSyncStep(room);
      return;
    }

    if (room.mode === 'scale-duel') {
      if (player.pendingScaleSide !== undefined) return;
      player.pendingScaleSide = null;
      player.stepGuessed = true;
      player.roundStatus = 'skipped';
      this.checkScaleDuelCompletion(room);
      return;
    }

    if (room.mode === 'emoji-movies') {
      if (player.stepGuessed) return;
      player.stepGuessed = true;
      player.roundStatus = 'skipped';
      this.maybeAdvanceSyncStep(room);
      return;
    }

    if (room.mode === 'song-timeline') {
      if (player.pendingTimelineCorrect !== undefined) return;
      player.pendingTimelineCorrect = false;
      player.stepGuessed = true;
      player.roundStatus = 'skipped';
      this.checkTimelineCompletion(room);
      return;
    }

    if (room.mode === 'speed-race') {
      if (player.attemptIndex >= TOTAL_STEPS) return;
      player.attemptIndex += 1;
      if (player.attemptIndex >= TOTAL_STEPS) {
        player.roundStatus = 'skipped';
      }
      this.checkRaceCompletion(room);
    }
  }

  buzzIn(playerId: string, roundIndex: number): void {
    const room = this.getRoomForPlayer(playerId);
    if (
      !room ||
      room.mode !== 'buzz-in' ||
      room.phase !== 'playing' ||
      room.currentRound !== roundIndex ||
      room.buzzedPlayerId !== null
    ) {
      return;
    }

    const player = room.players.get(playerId);
    if (!player || !player.connected) return;
    if (player.roundStatus === 'solved' || player.roundStatus === 'locked-out') return;

    this.touchIdleTimer(room);
    const now = this.nowFn();
    room.remainingStepMs =
      room.stepTimerSec === 0 ? 0 : Math.max(5_000, (room.phaseEndsAt ?? now) - now);
    room.buzzedPlayerId = playerId;
    const buzzWindowMs = room.buzzTimeSec * 1000;
    room.phase = 'buzz-window';
    room.phaseEndsAt = now + buzzWindowMs;

    const gen = room.roundGeneration;
    this.clearActiveTimer(room);
    room.activeTimer = setTimeout(() => {
      if (room.roundGeneration !== gen || room.phase !== 'buzz-window') return;
      if (room.buzzedPlayerId !== playerId) return;

      const penalty = BUZZ_PENALTY_POINTS;
      player.score -= penalty;
      player.roundPointsDelta -= penalty;
      player.roundStatus = 'locked-out';
      player.stepGuessed = true;
      this.sendDirect(playerId, {
        type: 'guess_feedback',
        roundIndex,
        status: 'wrong',
        message: `Time ran out on your buzz (-${penalty} pts). Unlocked on next snippet.`,
        pointsAwarded: -penalty,
        lockedOut: true,
      });
      this.resumeAfterFailedBuzz(room);
    }, buzzWindowMs);

    this.broadcastRoom(room);
  }

  nextRound(playerId: string): void {
    const room = this.requireHostInPhase(playerId, ['round-reveal']);
    if (!room) return;
    void this.advanceFromReveal(room);
  }

  hostForceSkip(playerId: string, roundIndex: number): void {
    const room = this.requireHostInPhase(playerId, ['loading-round', 'playing', 'buzz-window']);
    if (!room || room.currentRound !== roundIndex) return;

    this.touchIdleTimer(room);

    if (room.phase === 'loading-round') {
      if (room.currentRoundData) {
        this.enterPlayingPhase(room);
      }
      return;
    }

    if (room.phase === 'buzz-window') {
      this.clearActiveTimer(room);
      room.buzzedPlayerId = null;
      room.phase = 'playing';
      room.notice = 'Host skipped the buzz turn.';
      this.advanceStepOrReveal(room);
      return;
    }

    if (room.mode === 'speed-race' || room.mode === 'song-timeline' || room.mode === 'scale-duel') {
      room.notice = 'Host skipped ahead to reveal.';
      this.enterRoundReveal(room);
      return;
    }

    room.notice = 'Host skipped to next snippet.';
    this.advanceStepOrReveal(room);
  }

  kickPlayer(hostPlayerId: string, targetPlayerId: string): void {
    const room = this.requireHostInPhase(hostPlayerId, [
      'lobby',
      'loading-round',
      'playing',
      'buzz-window',
      'round-reveal',
      'finished',
    ]);
    if (!room || !targetPlayerId || targetPlayerId === hostPlayerId) return;

    const target = room.players.get(targetPlayerId);
    if (!target) return;

    room.players.delete(targetPlayerId);
    this.playerRoomIndex.delete(targetPlayerId);
    this.touchIdleTimer(room);

    this.sendDirect(targetPlayerId, {
      type: 'kicked',
      roomCode: room.code,
      reason: 'You were removed from the room by the host.',
    });

    room.notice = `${target.name} was removed by the host.`;

    const hasConnected = [...room.players.values()].some((p) => p.connected);
    if (!hasConnected) {
      this.destroyRoom(room.code);
      return;
    }

    this.reconcileActivePhaseAfterPlayerChange(room, targetPlayerId);
  }

  playAgain(playerId: string): void {
    const room = this.requireHostInPhase(playerId, ['finished']);
    if (!room) return;

    this.clearActiveTimer(room);
    room.roundGeneration += 1;
    room.phase = 'lobby';
    room.stepIndex = 0;
    room.currentRound = 0;
    room.phaseEndsAt = null;
    room.buzzedPlayerId = null;
    room.currentRoundData = null;
    room.lastRevealedTrack = null;
    room.timelineAnchor = null;
    room.currentScalePair = null;
    room.currentEmojiPuzzle = null;
    room.notice = null;

    for (const [id, player] of room.players.entries()) {
      if (!player.connected) {
        room.players.delete(id);
        this.playerRoomIndex.delete(id);
      } else {
        player.score = 0;
        player.roundStatus = 'idle';
        player.attemptIndex = 0;
        player.stepGuessed = false;
        player.roundPointsDelta = 0;
        player.timelineCards = [];
        player.pendingTimelineCorrect = undefined;
        player.pendingScaleSide = undefined;
        player.pendingScaleSubmittedAt = undefined;
      }
    }

    this.broadcastRoom(room);
  }

  leaveRoom(playerId: string): void {
    const code = this.playerRoomIndex.get(playerId);
    if (!code) return;
    this.playerRoomIndex.delete(playerId);

    const room = this.rooms.get(code);
    if (!room) return;

    const leaving = room.players.get(playerId);
    if (!leaving) return;

    room.players.delete(playerId);
    this.reassignHostIfNeeded(room);

    const hasConnected = [...room.players.values()].some((p) => p.connected);
    if (!hasConnected) {
      this.destroyRoom(code);
      return;
    }

    this.reconcileActivePhaseAfterPlayerChange(room, playerId);
  }

  handleDisconnect(playerId: string): void {
    const code = this.playerRoomIndex.get(playerId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room) return;

    const player = room.players.get(playerId);
    if (!player) return;

    if (room.phase === 'lobby') {
      this.leaveRoom(playerId);
      return;
    }

    player.connected = false;
    this.reassignHostIfNeeded(room);

    const hasConnected = [...room.players.values()].some((p) => p.connected);
    if (!hasConnected) {
      this.destroyRoom(code);
      return;
    }

    this.reconcileActivePhaseAfterPlayerChange(room, playerId);
  }

  private reconcileActivePhaseAfterPlayerChange(room: InternalRoom, departedPlayerId: string): void {
    if (room.phase === 'buzz-window' && room.buzzedPlayerId === departedPlayerId) {
      this.resumeAfterFailedBuzz(room);
      return;
    }

    if (room.phase === 'loading-round') {
      const allReady = [...room.players.values()]
        .filter((p) => p.connected)
        .every((p) => p.roundStatus === 'ready');
      if (allReady && room.currentRoundData) {
        this.enterPlayingPhase(room);
        return;
      }
    } else if (room.phase === 'playing') {
      if (room.mode === 'classic-sync' || room.mode === 'buzz-in') {
        this.maybeAdvanceSyncStep(room);
        return;
      }
      if (room.mode === 'artist-blitz') {
        this.checkArtistBlitzCompletionOrAdvance(room);
        return;
      }
      if (room.mode === 'song-timeline') {
        this.checkTimelineCompletion(room);
        return;
      }
      if (room.mode === 'scale-duel') {
        this.checkScaleDuelCompletion(room);
        return;
      }
      if (room.mode === 'emoji-movies') {
        this.maybeAdvanceSyncStep(room);
        return;
      }
      if (room.mode === 'speed-race') {
        this.checkRaceCompletion(room);
        return;
      }
    }

    this.broadcastRoom(room);
  }

  private reassignHostIfNeeded(room: InternalRoom): void {
    const connected = [...room.players.values()].filter((p) => p.connected);
    if (connected.some((p) => p.isHost)) return;
    for (const p of room.players.values()) p.isHost = false;
    connected.sort((a, b) => a.joinedAt - b.joinedAt);
    if (connected[0]) {
      connected[0].isHost = true;
    }
  }

  private getRoomForPlayer(playerId: string): InternalRoom | null {
    const code = this.playerRoomIndex.get(playerId);
    if (!code) return null;
    return this.rooms.get(code) ?? null;
  }

  private requireHostInPhase(playerId: string, allowedPhases: RoomPhase[]): InternalRoom | null {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return null;
    const player = room.players.get(playerId);
    if (!player || !player.isHost) {
      this.sendError(playerId, 'HOST_ONLY', 'Only the room host can perform that action.');
      return null;
    }
    if (!allowedPhases.includes(room.phase)) {
      return null;
    }
    return room;
  }

  private async beginRound(room: InternalRoom, roundIndex: number): Promise<void> {
    this.clearActiveTimer(room);
    room.roundGeneration += 1;
    const gen = room.roundGeneration;

    room.currentRound = roundIndex;
    room.phase = 'loading-round';
    room.stepIndex = 0;
    room.phaseEndsAt = null;
    room.buzzedPlayerId = null;
    room.currentRoundData = null;
    room.lastRevealedTrack = null;
    room.currentScalePair = null;
    room.currentEmojiPuzzle = null;

    for (const player of room.players.values()) {
      player.roundStatus = 'idle';
      player.attemptIndex = 0;
      player.stepGuessed = false;
      player.roundPointsDelta = 0;
      player.pendingTimelineCorrect = undefined;
      player.pendingScaleSide = undefined;
      player.pendingScaleSubmittedAt = undefined;
    }

    if (room.mode === 'scale-duel') {
      const pair = await this.scalePairResolver(room.packIds, room.usedTrackKeys);
      if (!this.rooms.has(room.code) || room.roundGeneration !== gen) return;
      if (!pair) {
        room.notice = 'Could not load country duel stats for this round; skipping ahead.';
        await this.advanceFromReveal(room);
        return;
      }
      room.currentScalePair = pair;
      this.enterPlayingPhase(room);
      return;
    }

    if (room.mode === 'emoji-movies') {
      const puzzle = await this.emojiPuzzleResolver(room.packIds, room.usedTrackKeys);
      if (!this.rooms.has(room.code) || room.roundGeneration !== gen) return;
      if (!puzzle) {
        room.notice = 'Could not load an emoji movie puzzle for this round; skipping ahead.';
        await this.advanceFromReveal(room);
        return;
      }
      room.currentEmojiPuzzle = puzzle;
      this.enterPlayingPhase(room);
      return;
    }

    this.broadcastRoom(room);

    const resolved = await this.trackResolver(room.packIds, room.customTracks, room.usedTrackKeys, {
      requireReleaseYear: room.mode === 'song-timeline',
      includeArtistChoices: room.mode === 'artist-blitz',
    });
    if (!this.rooms.has(room.code) || room.roundGeneration !== gen) return;

    if (!resolved) {
      room.notice = 'Could not load a playable preview for this round; skipping ahead.';
      await this.advanceFromReveal(room);
      return;
    }

    if (room.mode === 'artist-blitz' && (!resolved.artistChoices || resolved.artistChoices.length < 2)) {
      resolved.artistChoices = buildArtistChoices(
        {
          id: resolved.track.id,
          title: resolved.track.title,
          trackName: resolved.track.trackName,
          artistName: resolved.track.artistName,
          albumName: resolved.track.albumName,
          artworkUrl: resolved.track.artworkUrl,
          category: 'modern-bollywood',
        } satisfies CatalogTrack,
        [],
        4,
      );
    }

    room.currentRoundData = resolved;
    room.phaseEndsAt = this.nowFn() + LOADING_ROUND_TIMEOUT_MS;
    room.activeTimer = setTimeout(() => {
      if (!this.rooms.has(room.code) || room.roundGeneration !== gen || room.phase !== 'loading-round') {
        return;
      }
      this.enterPlayingPhase(room);
    }, LOADING_ROUND_TIMEOUT_MS);

    this.broadcastRoom(room);
  }

  private enterPlayingPhase(room: InternalRoom): void {
    this.clearActiveTimer(room);
    if (!room.currentRoundData && !room.currentScalePair && !room.currentEmojiPuzzle) return;

    room.phase = 'playing';
    room.stepIndex = 0;
    room.notice = null;

    for (const player of room.players.values()) {
      if (player.connected) {
        player.roundStatus = 'guessing';
        player.stepGuessed = false;
        player.attemptIndex = 0;
      }
    }

    if (room.mode === 'speed-race') {
      if (room.stepTimerSec === 0) {
        room.phaseEndsAt = null;
        this.broadcastRoom(room);
        return;
      }
      const raceDurationMs = room.stepTimerSec * 1000;
      room.phaseEndsAt = this.nowFn() + raceDurationMs;
      const gen = room.roundGeneration;
      room.activeTimer = setTimeout(() => {
        if (room.roundGeneration !== gen || room.phase !== 'playing') return;
        this.enterRoundReveal(room);
      }, raceDurationMs);
      this.broadcastRoom(room);
      return;
    }

    this.scheduleStepWindow(room, room.stepTimerSec === 0 ? null : room.stepTimerSec * 1000);
    this.broadcastRoom(room);
  }

  private scheduleStepWindow(room: InternalRoom, durationMs: number | null): void {
    this.clearActiveTimer(room);
    if (durationMs === null || durationMs <= 0) {
      room.phaseEndsAt = null;
      return;
    }
    room.phaseEndsAt = this.nowFn() + durationMs;
    const gen = room.roundGeneration;
    const stepAtSchedule = room.stepIndex;

    room.activeTimer = setTimeout(() => {
      if (
        !this.rooms.has(room.code) ||
        room.roundGeneration !== gen ||
        room.phase !== 'playing' ||
        room.stepIndex !== stepAtSchedule
      ) {
        return;
      }
      this.advanceStepOrReveal(room);
    }, durationMs);
  }

  private advanceStepOrReveal(room: InternalRoom): void {
    const maxSteps =
      room.mode === 'artist-blitz' || room.mode === 'emoji-movies'
        ? 2
        : room.mode === 'song-timeline' || room.mode === 'scale-duel'
          ? 1
          : TOTAL_STEPS;

    if (room.stepIndex + 1 >= maxSteps) {
      this.enterRoundReveal(room);
      return;
    }

    room.stepIndex += 1;
    for (const player of room.players.values()) {
      player.stepGuessed = false;
      if (
        player.connected &&
        player.roundStatus !== 'solved' &&
        !(room.mode === 'artist-blitz' && player.roundStatus === 'locked-out')
      ) {
        player.roundStatus = 'guessing';
      }
    }

    this.scheduleStepWindow(room, room.stepTimerSec === 0 ? null : room.stepTimerSec * 1000);
    this.broadcastRoom(room);
  }

  private checkArtistBlitzCompletionOrAdvance(room: InternalRoom): void {
    const connected = [...room.players.values()].filter((p) => p.connected);
    if (
      connected.length > 0 &&
      connected.every((p) => p.roundStatus === 'solved' || p.roundStatus === 'locked-out')
    ) {
      this.enterRoundReveal(room);
      return;
    }
    this.maybeAdvanceSyncStep(room);
  }

  private checkScaleDuelCompletion(room: InternalRoom): void {
    const connected = [...room.players.values()].filter((p) => p.connected);
    if (
      connected.length > 0 &&
      connected.every((p) => p.pendingScaleSide !== undefined)
    ) {
      this.enterRoundReveal(room);
      return;
    }
    this.broadcastRoom(room);
  }

  private checkTimelineCompletion(room: InternalRoom): void {
    const connected = [...room.players.values()].filter((p) => p.connected);
    if (
      connected.length > 0 &&
      connected.every((p) => p.pendingTimelineCorrect !== undefined)
    ) {
      this.enterRoundReveal(room);
      return;
    }
    this.broadcastRoom(room);
  }

  private maybeAdvanceSyncStep(room: InternalRoom): void {
    const active = [...room.players.values()].filter(
      (p) => p.connected && p.roundStatus !== 'solved',
    );
    if (active.length === 0) {
      this.enterRoundReveal(room);
      return;
    }
    if (active.every((p) => p.stepGuessed)) {
      this.advanceStepOrReveal(room);
      return;
    }
    this.broadcastRoom(room);
  }

  private checkRaceCompletion(room: InternalRoom): void {
    const connected = [...room.players.values()].filter((p) => p.connected);
    const allFinished =
      connected.length > 0 &&
      connected.every((p) => p.roundStatus === 'solved' || p.attemptIndex >= TOTAL_STEPS);
    if (allFinished) {
      this.enterRoundReveal(room);
      return;
    }
    this.broadcastRoom(room);
  }

  private resumeAfterFailedBuzz(room: InternalRoom): void {
    this.clearActiveTimer(room);
    room.buzzedPlayerId = null;

    const activeOnRound = [...room.players.values()].filter(
      (p) => p.connected && p.roundStatus !== 'solved',
    );
    if (activeOnRound.length === 0) {
      this.enterRoundReveal(room);
      return;
    }

    room.phase = 'playing';
    if (activeOnRound.every((p) => p.stepGuessed)) {
      this.advanceStepOrReveal(room);
      return;
    }

    this.scheduleStepWindow(
      room,
      room.stepTimerSec === 0 ? null : room.remainingStepMs,
    );
    this.broadcastRoom(room);
  }

  private calculateRoundPoints(room: InternalRoom, player: InternalPlayer, now: number): number {
    if (room.mode === 'speed-race') {
      const idx = Math.max(0, Math.min(TOTAL_STEPS - 1, player.attemptIndex));
      const base = MULTIPLAYER_STEP_POINTS[idx];
      if (!room.phaseEndsAt) return base;
      const remainingSec = Math.max(0, Math.round((room.phaseEndsAt - now) / 1000));
      return base + Math.min(225, remainingSec * 5);
    }

    const idx = Math.max(0, Math.min(TOTAL_STEPS - 1, room.stepIndex));
    const base = MULTIPLAYER_STEP_POINTS[idx];
    if (room.mode === 'buzz-in' || room.stepTimerSec === 0 || !room.phaseEndsAt) {
      return base;
    }

    const stepDurationMs = room.stepTimerSec * 1000;
    const remainingRatio = Math.max(
      0,
      Math.min(1, (room.phaseEndsAt - now) / stepDurationMs),
    );
    return base + Math.round(remainingRatio * 150);
  }

  private enterRoundReveal(room: InternalRoom): void {
    this.clearActiveTimer(room);

    if (room.mode === 'song-timeline' && room.currentRoundData) {
      const revealed = room.currentRoundData.track;
      const actualYear = revealed.releaseYear ?? 2015;
      const newCard: TimelineCardItem = {
        id: revealed.id,
        title: revealed.title,
        artistName: revealed.artistName,
        artworkUrl: revealed.artworkUrl,
        releaseYear: actualYear,
      };
      for (const player of room.players.values()) {
        if (player.pendingTimelineCorrect === true) {
          const pts = 200 + player.timelineCards.length * 20;
          player.score += pts;
          player.roundPointsDelta = pts;
          player.roundStatus = 'solved';
          const merged = [...player.timelineCards, newCard];
          merged.sort((a, b) => a.releaseYear - b.releaseYear || a.id - b.id);
          player.timelineCards = merged;
        } else if (player.connected) {
          player.roundStatus = 'wrong';
          player.roundPointsDelta = 0;
        }
        player.pendingTimelineCorrect = undefined;
      }
    }

    if (room.mode === 'scale-duel' && room.currentScalePair) {
      const { anchor: left, challenger: right } = room.currentScalePair;
      const winnerSide: 'left' | 'right' | 'tie' =
        left.value === right.value ? 'tie' : left.value > right.value ? 'left' : 'right';
      const stepDurationMs = room.stepTimerSec > 0 ? room.stepTimerSec * 1000 : 0;

      for (const player of room.players.values()) {
        const picked = player.pendingScaleSide;
        const won =
          (picked === 'left' || picked === 'right') &&
          (winnerSide === 'tie' || picked === winnerSide);
        if (won) {
          let bonus = 0;
          if (stepDurationMs > 0 && room.phaseEndsAt && player.pendingScaleSubmittedAt) {
            const ratio = Math.max(
              0,
              Math.min(1, (room.phaseEndsAt - player.pendingScaleSubmittedAt) / stepDurationMs),
            );
            bonus = Math.round(ratio * 50);
          }
          const pts = 200 + bonus;
          player.score += pts;
          player.roundPointsDelta = pts;
          player.roundStatus = 'solved';
        } else if (player.connected) {
          player.roundStatus = 'wrong';
          player.roundPointsDelta = 0;
        }
        player.pendingScaleSide = undefined;
        player.pendingScaleSubmittedAt = undefined;
      }
    }

    if (room.mode === 'emoji-movies') {
      for (const player of room.players.values()) {
        if (player.connected && player.roundStatus !== 'solved') {
          player.roundStatus = 'wrong';
          player.roundPointsDelta = 0;
        }
      }
    }

    room.phase = 'round-reveal';
    room.buzzedPlayerId = null;
    room.lastRevealedTrack = room.currentRoundData ? room.currentRoundData.track : null;
    room.phaseEndsAt = this.nowFn() + ROUND_REVEAL_DURATION_MS;

    const gen = room.roundGeneration;
    room.activeTimer = setTimeout(() => {
      if (!this.rooms.has(room.code) || room.roundGeneration !== gen || room.phase !== 'round-reveal') {
        return;
      }
      void this.advanceFromReveal(room);
    }, ROUND_REVEAL_DURATION_MS);

    this.broadcastRoom(room);
  }

  private async advanceFromReveal(room: InternalRoom): Promise<void> {
    this.clearActiveTimer(room);
    const nextIdx = room.currentRound + 1;
    if (nextIdx >= room.totalRounds) {
      room.phase = 'finished';
      room.phaseEndsAt = null;
      this.broadcastRoom(room);
      return;
    }
    await this.beginRound(room, nextIdx);
  }
}
