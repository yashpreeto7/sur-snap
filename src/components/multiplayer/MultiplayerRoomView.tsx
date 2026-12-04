import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  FastForward,
  Film,
  Flame,
  Globe,
  HelpCircle,
  Lock,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  Scale,
  Search,
  SkipForward,
  SlidersHorizontal,
  Trophy,
  UserX,
  Users,
} from 'lucide-react';
import { BUILTIN_PACK_COUNTS, CATEGORIES } from '../../data/categories';
import emojiMoviesRaw from '../../data/arcade/emoji-movies.json';
import {
  getCachedCatalogTracks,
  loadBuiltinPacksForIds,
  scheduleIdleCatalogPreload,
} from '../../data/catalogClient';
import {
  suggestEmojiMovies,
  type EmojiMoviePuzzle,
} from '../../utils/arcade/emojiMoviesEngine';
import { formatMetricValue } from '../../utils/arcade/scaleDuelEngine';
import { collectRoomCustomTracks, normalizePackIds } from '../../utils/packSelection';
import { PackMultiPicker } from './PackMultiPicker';
import { AudioEngine } from '../../services/audioEngine';
import type { GuessFeedbackEvent } from '../../services/multiplayerClient';
import {
  ATTEMPT_DURATIONS,
  MAX_PREVIEW_SECONDS,
  getSnippetPlaybackWindow,
  type CatalogTrack,
  type CustomPlaylist,
  type SearchSuggestion,
  type SnippetOrigin,
} from '../../types/game';
import {
  BUZZ_TIME_PRESETS,
  MULTIPLAYER_STEP_POINTS,
  STEP_TIMER_PRESETS,
  type PublicRoomPlayer,
  type PublicRoomState,
  type RoomMode,
  type RoomSettingsInput,
  type RoomTrackInput,
  type TeamId,
} from '../../types/multiplayer';
import { describeTimelineSlotLabel } from '../../utils/timelineEngine';
import { GuessInput } from '../GuessInput';

interface MultiplayerRoomViewProps {
  room: PublicRoomState;
  myPlayerId: string | null;
  clockOffsetMs: number;
  customPlaylists: CustomPlaylist[];
  feedback: GuessFeedbackEvent | null;
  errorMessage: string | null;
  audioEngine: AudioEngine;
  playFromCheckpoint: boolean;
  onUpdateSettings: (settings: RoomSettingsInput, customTracks?: RoomTrackInput[]) => void;
  onStartMatch: () => void;
  onRoundReady: (roundIndex: number) => void;
  onSubmitGuess: (roundIndex: number, suggestion: SearchSuggestion) => void;
  onSubmitArtistChoice: (roundIndex: number, choiceIndex: number) => void;
  onSubmitTimelineSlot: (roundIndex: number, slotIndex: number) => void;
  onSubmitScaleChoice: (roundIndex: number, side: 'left' | 'right') => void;
  onSubmitEmojiGuess: (roundIndex: number, guess: string) => void;
  onSwitchTeam: (team: TeamId) => void;
  onSkipStep: (roundIndex: number) => void;
  onHostForceSkip: (roundIndex: number) => void;
  onKickPlayer: (targetPlayerId: string) => void;
  onBuzzIn: (roundIndex: number) => void;
  onToggleCheckpoint: () => void;
  onNextRound: () => void;
  onPlayAgain: () => void;
  onLeaveRoom: () => void;
  onOpenImport?: () => void;
  onManagePlaylist?: (playlistId: string) => void;
}

const EMOJI_MOVIES_CATALOG = emojiMoviesRaw as EmojiMoviePuzzle[];

const MODE_LABELS: Record<RoomMode, string> = {
  'classic-sync': 'Classic Sync',
  'speed-race': 'Speed Race',
  'buzz-in': 'Buzz-In',
  'artist-blitz': 'Artist Blitz',
  'song-timeline': 'Song Timeline',
  'scale-duel': 'Scale Duel Live',
  'emoji-movies': 'Cinema Emoji Live',
};

const SCALE_DECK_LABELS: Record<string, string> = {
  all: 'All Stats (249)',
  population: 'Population',
  area: 'Land Area',
  borders: 'Borders',
};

const EMOJI_DECK_LABELS: Record<string, string> = {
  all: 'All Films (136)',
  bollywood: 'Bollywood',
  global: 'Global Cinema',
};

function getAttemptIdxForRoomStep(
  mode: RoomMode,
  stepIndex: number,
  raceSelectedStep: number,
): number {
  if (mode === 'speed-race') return Math.min(5, raceSelectedStep);
  if (mode === 'artist-blitz') return stepIndex === 0 ? 2 : 3;
  if (mode === 'song-timeline') return 4;
  return Math.min(5, stepIndex);
}

function legacyCopyText(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

function CopyInviteButton({ roomCode }: { roomCode: string }) {
  const [statusState, setStatusState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const timerRef = useRef<number | null>(null);
  const lastAnnouncementRef = useRef('');

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    const shareUrl = `${window.location.origin}/?room=${roomCode}`;
    let ok = false;
    try {
      await navigator.clipboard.writeText(shareUrl);
      ok = true;
    } catch {
      ok = legacyCopyText(shareUrl);
    }

    if (timerRef.current !== null) window.clearTimeout(timerRef.current);

    let msg = ok ? 'Invite link copied' : 'Copy failed';
    if (msg === lastAnnouncementRef.current) {
      msg += '\u00A0';
    }
    lastAnnouncementRef.current = msg;

    setStatusState(ok ? 'copied' : 'failed');
    setStatusMessage(msg);

    timerRef.current = window.setTimeout(() => {
      setStatusState('idle');
      setStatusMessage('');
    }, 2200);
  };

  return (
    <span className="inline-flex items-center gap-2 relative">
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={`Copy invite link for room ${roomCode}`}
        className="min-h-[38px] px-3 py-1.5 rounded-sm bg-espresso hover:bg-umber border border-bronze hover:border-terracotta text-xs font-semibold text-ochre hover:text-cream inline-flex items-center gap-1.5 transition cursor-pointer"
      >
        {statusState === 'copied' ? (
          <Check size={14} aria-hidden="true" />
        ) : (
          <Copy size={14} aria-hidden="true" />
        )}
        <span>{statusState === 'copied' ? 'Copied!' : 'Copy Invite Link'}</span>
      </button>
      <span
        role="status"
        className={`text-[11px] font-medium transition-opacity duration-150 ${
          statusMessage
            ? statusState === 'failed'
              ? 'text-rust opacity-100'
              : 'text-sage opacity-100'
            : 'opacity-0 pointer-events-none'
        }`}
      >
        {statusMessage}
      </span>
    </span>
  );
}

function renderPlayerStatusBadge(player: PublicRoomPlayer) {
  switch (player.roundStatus) {
    case 'solved':
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-sm bg-sage/15 border border-sage/50 text-sage">
          <Check size={11} aria-hidden="true" />
          Solved
        </span>
      );
    case 'artist-match':
      return (
        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-sm bg-ochre/15 border border-ochre/50 text-ochre">
          Artist ~
        </span>
      );
    case 'locked-out':
      return (
        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-sm bg-rust/15 border border-rust/50 text-rust">
          Step Lock
        </span>
      );
    case 'wrong':
      return (
        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-sm bg-rust/10 border border-rust/40 text-rust">
          Missed
        </span>
      );
    case 'skipped':
      return (
        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-sm bg-espresso border border-bronze text-sand">
          Skipped
        </span>
      );
    case 'ready':
      return (
        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-sm bg-terracotta/15 border border-terracotta/50 text-terracotta-warm">
          Locked / Ready
        </span>
      );
    default:
      return (
        <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-sm bg-espresso border border-brass-taupe text-clay">
          Listening
        </span>
      );
  }
}

export function MultiplayerRoomView({
  room,
  myPlayerId,
  clockOffsetMs,
  customPlaylists,
  feedback,
  errorMessage,
  audioEngine,
  playFromCheckpoint,
  onUpdateSettings,
  onStartMatch,
  onRoundReady,
  onSubmitGuess,
  onSubmitArtistChoice,
  onSubmitTimelineSlot,
  onSubmitScaleChoice,
  onSubmitEmojiGuess,
  onSwitchTeam,
  onSkipStep,
  onHostForceSkip,
  onKickPlayer,
  onBuzzIn,
  onToggleCheckpoint,
  onNextRound,
  onPlayAgain,
  onLeaveRoom,
  onOpenImport,
  onManagePlaylist,
}: MultiplayerRoomViewProps) {
  const myPlayer = useMemo(
    () => room.players.find((p) => p.id === myPlayerId) ?? null,
    [room.players, myPlayerId],
  );
  const isHost = Boolean(myPlayer?.isHost);
  const roomPackIds = useMemo(
    () => normalizePackIds(room.packIds?.length ? room.packIds : [room.packId]),
    [room.packId, room.packIds],
  );
  const [localCatalog, setLocalCatalog] = useState<CatalogTrack[]>(() =>
    getCachedCatalogTracks(),
  );

  useEffect(() => {
    let cancelled = false;
    void loadBuiltinPacksForIds(roomPackIds).then(() => {
      if (!cancelled) {
        setLocalCatalog(getCachedCatalogTracks());
      }
    });
    return () => {
      cancelled = true;
    };
  }, [roomPackIds]);

  useEffect(() => scheduleIdleCatalogPreload(setLocalCatalog), []);
  const sortedPlayers = useMemo(
    () => [...room.players].sort((a, b) => b.score - a.score),
    [room.players],
  );

  const [nowTick, setNowTick] = useState(() => Date.now());
  const [loadedAudio, setLoadedAudio] = useState<{ url: string; buffer: AudioBuffer } | null>(
    null,
  );
  const [audioError, setAudioError] = useState<{ url: string; message: string } | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showRoomCode, setShowRoomCode] = useState(false);
  const [confirmKickId, setConfirmKickId] = useState<string | null>(null);
  const [racePicked, setRacePicked] = useState<{
    round: number;
    atAttempt: number;
    step: number;
  } | null>(null);
  const [emojiDraft, setEmojiDraft] = useState<{ roundKey: string; text: string }>({
    roundKey: '',
    text: '',
  });
  const [showLobbyAdvanced, setShowLobbyAdvanced] = useState(false);
  const isArcadeMode = room.mode === 'scale-duel' || room.mode === 'emoji-movies';
  const activeEmojiKey = `${room.currentRound}:${room.emojiRound?.id ?? ''}`;
  const emojiInput = emojiDraft.roundKey === activeEmojiKey ? emojiDraft.text : '';
  const emojiSuggestions = useMemo(
    () =>
      room.mode === 'emoji-movies' && emojiInput.trim().length > 0
        ? suggestEmojiMovies(emojiInput, EMOJI_MOVIES_CATALOG, 6)
        : [],
    [room.mode, emojiInput],
  );

  const lastAutoPlayedKeyRef = useRef<string>('');
  const guessInputRef = useRef<HTMLInputElement>(null);

  const audioBuffer =
    room.audioUrl && loadedAudio?.url === room.audioUrl ? loadedAudio.buffer : null;
  const audioLoadError =
    room.audioUrl && audioError?.url === room.audioUrl ? audioError.message : null;
  const unlockedRaceStep = Math.min(5, myPlayer?.attemptIndex ?? 0);
  const raceSelectedStep =
    racePicked &&
    racePicked.round === room.currentRound &&
    racePicked.atAttempt === unlockedRaceStep
      ? Math.min(unlockedRaceStep, racePicked.step)
      : unlockedRaceStep;
  const effectiveIsPlaying =
    isPlaying &&
    room.phase !== 'buzz-window' &&
    room.phase !== 'lobby' &&
    room.phase !== 'finished' &&
    Boolean(audioBuffer);

  // Sync live countdown every 150ms when phaseEndsAt is active
  useEffect(() => {
    if (!room.phaseEndsAt) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 150);
    return () => window.clearInterval(id);
  }, [room.phaseEndsAt]);

  const remainingSeconds = room.phaseEndsAt
    ? Math.max(0, Math.ceil((room.phaseEndsAt - (nowTick + clockOffsetMs)) / 1000))
    : null;

  const fetchAndSyncAudio = useCallback(
    async (audioUrl: string, roundIdx: number, signal?: AbortSignal) => {
      audioEngine.stop();
      try {
        const buffer = await audioEngine.loadBuffer(audioUrl, signal);
        if (signal?.aborted) return;
        setAudioError(null);
        setLoadedAudio({ url: audioUrl, buffer });
        onRoundReady(roundIdx);
      } catch (err) {
        if (signal?.aborted) return;
        setAudioError({
          url: audioUrl,
          message: err instanceof Error ? err.message : 'Failed to load round audio preview.',
        });
      }
    },
    [audioEngine, onRoundReady],
  );

  // Fetch round audio whenever a fresh round audioUrl arrives
  useEffect(() => {
    const audioUrl = room.audioUrl;
    if (isArcadeMode || !audioUrl || room.phase === 'lobby' || room.phase === 'finished') {
      audioEngine.stop();
      return;
    }

    if (loadedAudio?.url === audioUrl) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchAndSyncAudio(audioUrl, room.currentRound, controller.signal);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    isArcadeMode,
    room.audioUrl,
    room.currentRound,
    room.phase,
    audioEngine,
    fetchAndSyncAudio,
    loadedAudio,
  ]);

  // Stop audio immediately when someone buzzes in
  useEffect(() => {
    if (room.phase === 'buzz-window') {
      audioEngine.stop();
    }
  }, [room.phase, audioEngine]);

  const playDuration = useCallback(
    (endSec: number, startOffsetSec = 0) => {
      if (!audioBuffer) return;
      setIsPlaying(true);
      setElapsedSec(startOffsetSec);
      void audioEngine
        .playSnippet(
          audioBuffer,
          endSec,
          (elapsed) => setElapsedSec(elapsed),
          () => {
            setIsPlaying(false);
            setElapsedSec(0);
          },
          startOffsetSec,
        )
        .catch(() => {
          setIsPlaying(false);
        });
    },
    [audioBuffer, audioEngine],
  );

  // Auto-play newly unlocked snippet step in synchronized modes
  useEffect(() => {
    if (room.phase !== 'playing' || !audioBuffer) return;
    if (room.mode === 'speed-race') return;
    const key = `${room.currentRound}:${room.stepIndex}`;
    if (lastAutoPlayedKeyRef.current === key) return;
    lastAutoPlayedKeyRef.current = key;

    const timer = window.setTimeout(() => {
      const attemptIdx = getAttemptIdxForRoomStep(room.mode, room.stepIndex, 0);
      const win = getSnippetPlaybackWindow(
        attemptIdx,
        playFromCheckpoint,
        room.snippetOrigin,
        audioBuffer.duration,
      );
      playDuration(win.endSec, win.startSec);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    room.phase,
    room.mode,
    room.currentRound,
    room.stepIndex,
    room.snippetOrigin,
    audioBuffer,
    playDuration,
    playFromCheckpoint,
  ]);

  // Focus guess input automatically when current player wins the buzz
  useEffect(() => {
    if (room.phase === 'buzz-window' && room.buzzedPlayerId === myPlayerId) {
      guessInputRef.current?.focus();
    }
  }, [room.phase, room.buzzedPlayerId, myPlayerId]);

  const togglePlayback = () => {
    if (effectiveIsPlaying) {
      audioEngine.stop();
      setIsPlaying(false);
      setElapsedSec(0);
      return;
    }
    if (room.phase === 'round-reveal' || room.phase === 'finished') {
      playDuration(audioBuffer?.duration ?? MAX_PREVIEW_SECONDS, 0);
      return;
    }
    const attemptIdx = getAttemptIdxForRoomStep(room.mode, room.stepIndex, raceSelectedStep);
    const win = getSnippetPlaybackWindow(
      attemptIdx,
      playFromCheckpoint,
      room.snippetOrigin,
      audioBuffer?.duration ?? MAX_PREVIEW_SECONDS,
    );
    playDuration(win.endSec, win.startSec);
  };

  const handleLobbyPackChange = (nextPackIds: string[], nextPackName: string) => {
    const customTracks = collectRoomCustomTracks(nextPackIds, customPlaylists);
    onUpdateSettings(
      {
        mode: room.mode,
        packId: nextPackIds.length === 1 ? nextPackIds[0] : 'mix',
        packIds: nextPackIds,
        packName: nextPackName,
        roundCount: room.roundCount,
        stepTimerSec: room.stepTimerSec,
        buzzTimeSec: room.buzzTimeSec,
        isPublic: room.isPublic,
        teamMode: room.teamMode,
        snippetOrigin: room.snippetOrigin,
      },
      customTracks,
    );
  };

  const activeAttemptIdx = getAttemptIdxForRoomStep(room.mode, room.stepIndex, raceSelectedStep);
  const activeDurationSec =
    room.phase === 'round-reveal'
      ? MAX_PREVIEW_SECONDS
      : ATTEMPT_DURATIONS[activeAttemptIdx] ?? 15;

  const canCurrentPlayerGuess = (() => {
    if (!myPlayer) return false;
    if (myPlayer.roundStatus === 'solved' || myPlayer.roundStatus === 'locked-out') return false;
    if (room.mode === 'buzz-in') {
      return room.phase === 'buzz-window' && room.buzzedPlayerId === myPlayer.id;
    }
    if (room.phase !== 'playing') return false;
    if (
      room.mode === 'classic-sync' ||
      room.mode === 'artist-blitz' ||
      room.mode === 'song-timeline' ||
      room.mode === 'scale-duel'
    ) {
      return (
        myPlayer.roundStatus !== 'skipped' &&
        myPlayer.roundStatus !== 'wrong' &&
        myPlayer.roundStatus !== 'artist-match' &&
        myPlayer.roundStatus !== 'ready'
      );
    }
    if (room.mode === 'emoji-movies') {
      return myPlayer.roundStatus !== 'skipped';
    }
    return myPlayer.attemptIndex < ATTEMPT_DURATIONS.length;
  })();

  const teamTotals = useMemo(() => {
    let cyan = 0;
    let amber = 0;
    for (const p of room.players) {
      if (p.team === 'amber') amber += p.score;
      else cyan += p.score;
    }
    return { cyan, amber };
  }, [room.players]);

  const buzzedPlayerName =
    room.players.find((p) => p.id === room.buzzedPlayerId)?.name ?? 'Another player';

  return (
    <div className="w-full max-w-[1220px] mx-auto flex flex-col gap-4 py-1">
      {/* Top Room Header Bar */}
      <div className="rounded-sm bg-mahogany border border-brass-taupe px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-espresso border border-bronze">
            <span
              className="font-mono text-sm font-bold tracking-[0.2em] text-ochre select-all"
              aria-label={showRoomCode ? `Room code ${room.code}` : 'Room code hidden'}
            >
              {showRoomCode ? room.code : '••••'}
            </span>
            <button
              type="button"
              aria-pressed={showRoomCode}
              aria-label={showRoomCode ? 'Hide room code' : 'Show room code'}
              title={showRoomCode ? 'Hide code (stream safe)' : 'Show code'}
              onClick={() => setShowRoomCode((prev) => !prev)}
              className="p-1 rounded-sm hover:bg-umber text-sand hover:text-cream transition cursor-pointer"
            >
              {showRoomCode ? (
                <EyeOff size={14} aria-hidden="true" />
              ) : (
                <Eye size={14} aria-hidden="true" />
              )}
            </button>
          </div>
          <CopyInviteButton roomCode={room.code} />
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2.5 py-1 rounded-sm border ${
              room.isPublic
                ? 'bg-sage/15 border-sage/45 text-sage'
                : 'bg-espresso border-brass-taupe text-sand'
            }`}
          >
            {room.isPublic ? (
              <Globe size={12} aria-hidden="true" />
            ) : (
              <Lock size={12} aria-hidden="true" />
            )}
            <span>{room.isPublic ? 'Public' : 'Private'}</span>
          </span>
          <span className="text-xs font-semibold text-cream bg-espresso border border-brass-taupe px-2.5 py-1 rounded-sm">
            {MODE_LABELS[room.mode]}
          </span>
          {room.teamMode && (
            <span className="text-[11px] font-mono font-semibold text-ochre bg-espresso border border-ochre/35 px-2 py-0.5 rounded-sm">
              2 Teams
            </span>
          )}
          {!isArcadeMode && room.snippetOrigin === 'hook' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-terracotta-warm bg-umber border border-terracotta/45 px-2 py-0.5 rounded-sm">
              <Flame size={11} aria-hidden="true" />
              <span>Hook ~14s</span>
            </span>
          )}
          <span className="text-xs text-sand truncate max-w-[200px]">
            {room.packName}
          </span>
          {room.phase !== 'lobby' && (
            <span className="text-xs font-mono font-semibold text-ochre">
              Round {Math.min(room.currentRound + 1, room.totalRounds)} / {room.totalRounds}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {remainingSeconds !== null && room.phase !== 'lobby' && room.phase !== 'finished' && (
            <div
              className={`px-3 py-1 rounded-sm font-mono text-xs font-bold border ${
                remainingSeconds <= 5
                  ? 'bg-rust/15 border-rust/50 text-rust'
                  : 'bg-espresso border-bronze text-cream'
              }`}
              aria-label={`${remainingSeconds} seconds remaining`}
            >
              {remainingSeconds}s
            </div>
          )}

          <button
            type="button"
            onClick={onLeaveRoom}
            className="min-h-[38px] px-3 py-1.5 rounded-sm bg-espresso hover:bg-rust/15 border border-bronze hover:border-rust/50 text-xs font-semibold text-sand hover:text-cream inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <LogOut size={14} aria-hidden="true" />
            <span>Leave</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-sm bg-rust/15 border border-rust/50 px-4 py-2.5 text-xs text-cream"
        >
          {errorMessage}
        </div>
      )}

      {room.notice && (
        <div
          role="status"
          className="rounded-sm bg-umber border border-ochre/40 px-4 py-2.5 text-xs text-ochre"
        >
          {room.notice}
        </div>
      )}

      {/* Main Split: Stage + Live Scoreboard */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4 items-start">
        {/* LEFT GAME STAGE */}
        <section className="rounded-sm bg-mahogany border border-brass-taupe p-5 sm:p-6 flex flex-col gap-5">
          {room.phase === 'lobby' && (
            <div className="flex flex-col gap-5">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-normal text-cream">
                  Waiting Room
                </h1>
                <p className="text-xs sm:text-sm text-sand mt-1">
                  Share the invite link with friends. Once everyone joins, the host starts the match.
                </p>
              </div>

              {isHost ? (
                <div className="flex flex-col gap-3 rounded-sm bg-espresso border border-brass-taupe p-4">
                  {/* Essential Settings Row: Mode, Rounds, Visibility */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="lobby-mode" className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                        Mode
                      </label>
                      <select
                        id="lobby-mode"
                        value={room.mode}
                        onChange={(e) => {
                          const nextMode = e.target.value as RoomMode;
                          const isNextScale = nextMode === 'scale-duel';
                          const isNextEmoji = nextMode === 'emoji-movies';
                          const nextPackId = isNextScale
                            ? 'all'
                            : isNextEmoji
                              ? 'all'
                              : isArcadeMode
                                ? 'all-india'
                                : room.packId;
                          const nextPackIds =
                            isNextScale || isNextEmoji
                              ? [nextPackId]
                              : isArcadeMode
                                ? ['all-india']
                                : roomPackIds;
                          const nextPackName = isNextScale
                            ? SCALE_DECK_LABELS.all
                            : isNextEmoji
                              ? EMOJI_DECK_LABELS.all
                              : isArcadeMode
                                ? 'All India Mix'
                                : room.packName;
                          onUpdateSettings({
                            mode: nextMode,
                            packId: nextPackId,
                            packIds: nextPackIds,
                            packName: nextPackName,
                            roundCount: room.roundCount,
                            stepTimerSec: room.stepTimerSec,
                            buzzTimeSec: room.buzzTimeSec,
                            teamMode: room.teamMode,
                            snippetOrigin: room.snippetOrigin,
                          });
                        }}
                        className="px-3 py-2 rounded-sm bg-mahogany border border-bronze focus:border-terracotta focus:outline-none text-xs text-cream"
                      >
                        <option value="classic-sync">Classic Sync</option>
                        <option value="speed-race">Speed Race</option>
                        <option value="buzz-in">Buzz-In</option>
                        <option value="artist-blitz">Artist Blitz</option>
                        <option value="song-timeline">Song Timeline</option>
                        <option value="scale-duel">Scale Duel Live</option>
                        <option value="emoji-movies">Cinema Emoji Live</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="lobby-rounds" className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                        Rounds
                      </label>
                      <select
                        id="lobby-rounds"
                        value={room.roundCount}
                        onChange={(e) =>
                          onUpdateSettings({
                            mode: room.mode,
                            packId: room.packId,
                            packIds: roomPackIds,
                            packName: room.packName,
                            roundCount: Number(e.target.value),
                            stepTimerSec: room.stepTimerSec,
                            buzzTimeSec: room.buzzTimeSec,
                          })
                        }
                        className="px-3 py-2 rounded-sm bg-mahogany border border-bronze focus:border-terracotta focus:outline-none text-xs text-cream"
                      >
                        <option value={5}>5 Rounds</option>
                        <option value={10}>10 Rounds</option>
                        <option value={15}>15 Rounds</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                        Privacy
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {[
                          { value: false, label: 'Private', icon: Lock },
                          { value: true, label: 'Public', icon: Globe },
                        ].map((opt) => {
                          const Icon = opt.icon;
                          const checked = room.isPublic === opt.value;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  mode: room.mode,
                                  packId: room.packId,
                                  packIds: roomPackIds,
                                  packName: room.packName,
                                  roundCount: room.roundCount,
                                  stepTimerSec: room.stepTimerSec,
                                  buzzTimeSec: room.buzzTimeSec,
                                  isPublic: opt.value,
                                })
                              }
                              className={`py-2 px-2 rounded-sm border text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition ${
                                checked
                                  ? 'bg-umber border-terracotta text-cream'
                                  : 'bg-mahogany border-bronze text-sand hover:text-cream'
                              }`}
                            >
                              <Icon size={12} aria-hidden="true" />
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {room.mode === 'scale-duel' ? (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                        World Stat Deck
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {Object.entries(SCALE_DECK_LABELS).map(([id, label]) => {
                          const active = (roomPackIds[0] ?? 'all') === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  mode: room.mode,
                                  packId: id,
                                  packIds: [id],
                                  packName: label,
                                  roundCount: room.roundCount,
                                  stepTimerSec: room.stepTimerSec,
                                  buzzTimeSec: room.buzzTimeSec,
                                })
                              }
                              className={`px-3 py-2 rounded-sm border text-xs font-semibold cursor-pointer transition ${
                                active
                                  ? 'bg-umber border-terracotta text-cream'
                                  : 'bg-mahogany border-bronze text-sand hover:text-cream'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : room.mode === 'emoji-movies' ? (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                        Cinema Deck
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {Object.entries(EMOJI_DECK_LABELS).map(([id, label]) => {
                          const active = (roomPackIds[0] ?? 'all') === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  mode: room.mode,
                                  packId: id,
                                  packIds: [id],
                                  packName: label,
                                  roundCount: room.roundCount,
                                  stepTimerSec: room.stepTimerSec,
                                  buzzTimeSec: room.buzzTimeSec,
                                })
                              }
                              className={`px-3 py-2 rounded-sm border text-xs font-semibold cursor-pointer transition ${
                                active
                                  ? 'bg-umber border-terracotta text-cream'
                                  : 'bg-mahogany border-bronze text-sand hover:text-cream'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <PackMultiPicker
                      categories={CATEGORIES}
                      packCounts={BUILTIN_PACK_COUNTS}
                      customPlaylists={customPlaylists}
                      selectedPackIds={roomPackIds}
                      onChange={handleLobbyPackChange}
                      onOpenImport={onOpenImport}
                      onManagePlaylist={onManagePlaylist}
                    />
                  )}

                  {/* Collapsible Advanced Match Rules */}
                  <div className="rounded-sm bg-mahogany/70 border border-brass-taupe">
                    <button
                      type="button"
                      aria-expanded={showLobbyAdvanced}
                      onClick={() => setShowLobbyAdvanced((prev) => !prev)}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs text-sand hover:text-cream cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 font-semibold">
                        <SlidersHorizontal size={13} className="text-ochre" aria-hidden="true" />
                        <span>Advanced Match Rules</span>
                        <span className="font-mono text-[11px] font-normal text-clay">
                          (
                          {[
                            room.stepTimerSec === 0 ? 'Vote ∞' : `${room.stepTimerSec}s timer`,
                            ...(room.mode === 'buzz-in' ? [`${room.buzzTimeSec}s buzz`] : []),
                            room.teamMode ? '2 Teams' : 'Free-for-All',
                            ...(!isArcadeMode
                              ? [room.snippetOrigin === 'hook' ? 'Hook ~14s' : 'Intro 0s']
                              : []),
                          ].join(' · ')}
                          )
                        </span>
                      </span>
                      {showLobbyAdvanced ? (
                        <ChevronUp size={14} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={14} aria-hidden="true" />
                      )}
                    </button>

                    {showLobbyAdvanced && (
                      <div className="px-3 pb-3 pt-2 border-t border-brass-taupe/60 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="lobby-step-timer" className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                            {room.mode === 'speed-race' ? 'Round Timer' : 'Skip Timer'}
                          </label>
                          <select
                            id="lobby-step-timer"
                            value={room.stepTimerSec}
                            onChange={(e) =>
                              onUpdateSettings({
                                mode: room.mode,
                                packId: room.packId,
                                packIds: roomPackIds,
                                packName: room.packName,
                                roundCount: room.roundCount,
                                stepTimerSec: Number(e.target.value),
                                buzzTimeSec: room.buzzTimeSec,
                              })
                            }
                            className="px-3 py-2 rounded-sm bg-espresso border border-bronze focus:border-terracotta focus:outline-none text-xs text-cream"
                          >
                            {STEP_TIMER_PRESETS.map((sec) => (
                              <option key={sec} value={sec}>
                                {sec === 0 ? 'Vote Only (∞)' : `${sec}s`}
                              </option>
                            ))}
                          </select>
                        </div>

                        {room.mode === 'buzz-in' && (
                          <div className="flex flex-col gap-1.5">
                            <label htmlFor="lobby-buzz-time" className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                              Buzz Time
                            </label>
                            <select
                              id="lobby-buzz-time"
                              value={room.buzzTimeSec}
                              onChange={(e) =>
                                onUpdateSettings({
                                  mode: room.mode,
                                  packId: room.packId,
                                  packIds: roomPackIds,
                                  packName: room.packName,
                                  roundCount: room.roundCount,
                                  stepTimerSec: room.stepTimerSec,
                                  buzzTimeSec: Number(e.target.value),
                                })
                              }
                              className="px-3 py-2 rounded-sm bg-espresso border border-bronze focus:border-terracotta focus:outline-none text-xs text-cream"
                            >
                              {BUZZ_TIME_PRESETS.map((sec) => (
                                <option key={sec} value={sec}>
                                  {sec}s
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div className="flex flex-col gap-1.5">
                          <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                            Teams
                          </span>
                          <div className="grid grid-cols-2 gap-1.5">
                            {[
                              { val: false, label: 'Free-for-All' },
                              { val: true, label: '2 Teams' },
                            ].map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() =>
                                  onUpdateSettings({
                                    mode: room.mode,
                                    packId: room.packId,
                                    packIds: roomPackIds,
                                    packName: room.packName,
                                    roundCount: room.roundCount,
                                    stepTimerSec: room.stepTimerSec,
                                    buzzTimeSec: room.buzzTimeSec,
                                    teamMode: opt.val,
                                  })
                                }
                                className={`px-3 py-1.5 rounded-sm border text-xs font-semibold cursor-pointer transition ${
                                  room.teamMode === opt.val
                                    ? 'bg-umber border-terracotta text-cream'
                                    : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {!isArcadeMode && (
                          <div className="flex flex-col gap-1.5">
                            <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                              Audio Start
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              {(
                                [
                                  { val: 'intro', label: 'Intro (0s)' },
                                  { val: 'hook', label: 'Hook (~14s)' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.val}
                                  type="button"
                                  onClick={() =>
                                    onUpdateSettings({
                                      mode: room.mode,
                                      packId: room.packId,
                                      packIds: roomPackIds,
                                      packName: room.packName,
                                      roundCount: room.roundCount,
                                      stepTimerSec: room.stepTimerSec,
                                      buzzTimeSec: room.buzzTimeSec,
                                      snippetOrigin: opt.val as SnippetOrigin,
                                    })
                                  }
                                  className={`px-3 py-1.5 rounded-sm border text-xs font-semibold cursor-pointer transition ${
                                    room.snippetOrigin === opt.val
                                      ? 'bg-umber border-ochre text-ochre'
                                      : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-sm bg-espresso border border-brass-taupe p-4 flex flex-wrap gap-4 text-xs text-sand">
                  <div>
                    <span className="text-clay">Mode:</span>{' '}
                    <strong className="text-cream">{MODE_LABELS[room.mode]}</strong>
                  </div>
                  <div>
                    <span className="text-clay">Pack:</span>{' '}
                    <strong className="text-cream">{room.packName}</strong>
                  </div>
                  <div>
                    <span className="text-clay">Rounds:</span>{' '}
                    <strong className="text-cream font-mono">{room.roundCount}</strong>
                  </div>
                  <div>
                    <span className="text-clay">Timer:</span>{' '}
                    <strong className="text-cream font-mono">
                      {room.stepTimerSec === 0 ? 'Vote Only (∞)' : `${room.stepTimerSec}s`}
                    </strong>
                  </div>
                  {room.mode === 'buzz-in' && (
                    <div>
                      <span className="text-clay">Buzz Time:</span>{' '}
                      <strong className="text-cream font-mono">{room.buzzTimeSec}s</strong>
                    </div>
                  )}
                  <div>
                    <span className="text-clay">Format:</span>{' '}
                    <strong className="text-cream">
                      {room.teamMode ? '2 Teams (Terracotta vs Ochre)' : 'Free-for-All'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-clay">Clip Start:</span>{' '}
                    <strong className="text-cream">
                      {room.snippetOrigin === 'hook' ? 'Hook (~14s)' : 'Intro (0s)'}
                    </strong>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-xs text-sand">
                    {room.players.length} player{room.players.length === 1 ? '' : 's'} connected.
                  </p>
                  {room.teamMode && (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSwitchTeam('cyan')}
                        className={`px-2.5 py-1 rounded-sm text-[11px] font-semibold border cursor-pointer transition ${
                          myPlayer?.team !== 'amber'
                            ? 'bg-umber border-terracotta text-terracotta-warm'
                            : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                        }`}
                      >
                        Team Terracotta
                      </button>
                      <button
                        type="button"
                        onClick={() => onSwitchTeam('amber')}
                        className={`px-2.5 py-1 rounded-sm text-[11px] font-semibold border cursor-pointer transition ${
                          myPlayer?.team === 'amber'
                            ? 'bg-umber border-ochre text-ochre'
                            : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                        }`}
                      >
                        Team Ochre
                      </button>
                    </div>
                  )}
                </div>
                {isHost ? (
                  <button
                    type="button"
                    onClick={onStartMatch}
                    className="py-3 px-6 rounded-sm bg-terracotta hover:bg-terracotta-warm text-sm font-bold text-espresso inline-flex items-center gap-2 cursor-pointer transition analog-btn"
                  >
                    <Play size={16} fill="currentColor" aria-hidden="true" />
                    <span>Start Match</span>
                  </button>
                ) : (
                  <span className="text-xs font-mono text-ochre">
                    Waiting for host to start...
                  </span>
                )}
              </div>
            </div>
          )}

          {(room.phase === 'loading-round' ||
            room.phase === 'playing' ||
            room.phase === 'buzz-window') && (
            <div className="flex flex-col gap-5">
              {/* Snippet Progress Boxes (Music Modes Only) */}
              {isArcadeMode ? null : room.mode === 'artist-blitz' ? (
                <div className="grid grid-cols-2 gap-2.5 max-w-sm" role="group" aria-label="Snippet durations">
                  {[
                    { step: 0, idx: 2, dur: 3, pts: 250 },
                    { step: 1, idx: 3, dur: 7, pts: 150 },
                  ].map((item) => {
                    const isUnlocked = item.step <= room.stepIndex;
                    const isActive = item.step === room.stepIndex;
                    return (
                      <button
                        key={item.dur}
                        type="button"
                        disabled={!isUnlocked || !audioBuffer}
                        onClick={() => {
                          const win = getSnippetPlaybackWindow(
                            item.idx,
                            playFromCheckpoint,
                            room.snippetOrigin,
                            audioBuffer?.duration ?? MAX_PREVIEW_SECONDS,
                          );
                          playDuration(win.endSec, win.startSec);
                        }}
                        className={`h-14 rounded-sm border font-mono text-xs font-bold transition flex flex-col items-center justify-center ${
                          isActive
                            ? 'bg-umber border-terracotta text-cream shadow-[inset_0_0_0_1px_#D96B43]'
                            : isUnlocked
                              ? 'bg-espresso border-bronze text-sand hover:border-terracotta-warm hover:text-cream cursor-pointer'
                              : 'bg-espresso/50 border-brass-taupe/60 text-clay/60 cursor-default'
                        }`}
                      >
                        <span>{item.dur}s</span>
                        <span className="text-[9px] font-normal text-clay">{item.pts} pts</span>
                      </button>
                    );
                  })}
                </div>
              ) : room.mode !== 'song-timeline' ? (
                <div
                  className="grid grid-cols-6 gap-2 sm:gap-3"
                  role="group"
                  aria-label="Snippet durations"
                >
                  {ATTEMPT_DURATIONS.map((dur, idx) => {
                    const unlockedIdx =
                      room.mode === 'speed-race' ? myPlayer?.attemptIndex ?? 0 : room.stepIndex;
                    const isUnlocked = idx <= unlockedIdx;
                    const isActive =
                      room.mode === 'speed-race' ? idx === raceSelectedStep : idx === room.stepIndex;

                    return (
                      <button
                        key={dur}
                        type="button"
                        disabled={!isUnlocked || !audioBuffer}
                        onClick={() => {
                          if (room.mode === 'speed-race') {
                            setRacePicked({
                              round: room.currentRound,
                              atAttempt: unlockedRaceStep,
                              step: idx,
                            });
                          }
                          const win = getSnippetPlaybackWindow(
                            idx,
                            playFromCheckpoint,
                            room.snippetOrigin,
                            audioBuffer?.duration ?? MAX_PREVIEW_SECONDS,
                          );
                          playDuration(win.endSec, win.startSec);
                        }}
                        className={`h-14 rounded-sm border font-mono text-xs font-bold transition flex flex-col items-center justify-center ${
                          isActive
                            ? 'bg-umber border-terracotta text-cream shadow-[inset_0_0_0_1px_#D96B43]'
                            : isUnlocked
                              ? 'bg-espresso border-bronze text-sand hover:border-terracotta-warm hover:text-cream cursor-pointer'
                              : 'bg-espresso/50 border-brass-taupe/60 text-clay/60 cursor-default'
                        }`}
                      >
                        <span>{dur}s</span>
                        <span className="text-[9px] font-normal text-clay">
                          {MULTIPLAYER_STEP_POINTS[idx]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {/* Audio Loader / Player Controls (Hidden for Visual Arcade Modes) */}
              {isArcadeMode ? (
                <div className="rounded-sm bg-espresso border border-brass-taupe px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs text-sand">
                    {room.mode === 'scale-duel' ? (
                      <Scale size={16} className="text-terracotta-warm shrink-0" aria-hidden="true" />
                    ) : (
                      <Film size={16} className="text-ochre shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {room.mode === 'scale-duel'
                        ? 'Which country ranks HIGHER? Picks stay private until everyone locks in (+200 base pts + up to 50 speed pts).'
                        : room.stepIndex === 0
                          ? 'Solve from the emojis alone for 300+ pts, or vote Skip to unlock the Plot Hint.'
                          : 'Plot Hint unlocked! Solve now for 175+ pts.'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {myPlayer?.roundStatus !== 'solved' && (
                      <button
                        type="button"
                        disabled={
                          room.phase !== 'playing' ||
                          myPlayer?.roundStatus === 'skipped' ||
                          myPlayer?.roundStatus === 'ready'
                        }
                        onClick={() => onSkipStep(room.currentRound)}
                        className="px-3.5 py-2 rounded-sm bg-mahogany hover:bg-umber border border-bronze text-xs font-semibold text-sand hover:text-cream inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                      >
                        <SkipForward size={13} aria-hidden="true" />
                        <span>
                          {room.mode === 'emoji-movies' && room.stepIndex === 0
                            ? 'Vote Hint'
                            : 'Vote Reveal'}
                        </span>
                      </button>
                    )}
                    {isHost && room.phase === 'playing' && (
                      <button
                        type="button"
                        onClick={() => onHostForceSkip(room.currentRound)}
                        className="px-3.5 py-2 rounded-sm bg-umber hover:bg-mahogany border border-ochre/45 text-xs font-semibold text-ochre inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FastForward size={13} aria-hidden="true" />
                        <span>
                          {room.mode === 'emoji-movies' && room.stepIndex === 0
                            ? 'Force Hint'
                            : 'Force Reveal'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-sm bg-espresso border border-brass-taupe p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                {audioLoadError ? (
                  <div className="flex items-center justify-between gap-3 w-full text-xs text-rust">
                    <span>{audioLoadError}</span>
                    {room.audioUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setAudioError(null);
                          void fetchAndSyncAudio(room.audioUrl!, room.currentRound);
                        }}
                        className="px-3 py-1.5 rounded-sm bg-mahogany hover:bg-umber border border-bronze text-cream font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                ) : room.phase === 'loading-round' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 w-full text-xs text-sand">
                    <div className="flex items-center gap-3">
                      <span className="w-4 h-4 rounded-full border-2 border-brass-taupe border-t-terracotta animate-spin" />
                      <span>
                        {audioBuffer
                          ? 'Synced! Waiting for room countdown...'
                          : 'Loading encrypted preview for all players...'}
                      </span>
                    </div>
                    {isHost && room.audioUrl && (
                      <button
                        type="button"
                        onClick={() => onHostForceSkip(room.currentRound)}
                        className="px-3 py-1.5 rounded-sm bg-umber hover:bg-mahogany border border-ochre/45 text-ochre font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FastForward size={13} aria-hidden="true" />
                        <span>Force Start Round</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={!audioBuffer || room.phase === 'buzz-window'}
                        onClick={togglePlayback}
                        aria-label={
                          effectiveIsPlaying ? 'Pause snippet' : `Play ${activeDurationSec}s snippet`
                        }
                        className="w-12 h-12 rounded-full bg-terracotta hover:bg-terracotta-warm border border-terracotta-warm flex items-center justify-center text-espresso cursor-pointer transition analog-btn disabled:opacity-50"
                      >
                        {effectiveIsPlaying ? (
                          <Pause size={20} fill="currentColor" aria-hidden="true" />
                        ) : (
                          <Play size={20} fill="currentColor" className="ml-0.5" aria-hidden="true" />
                        )}
                      </button>
                      <div>
                        <div className="text-xs font-bold text-cream font-mono">
                          {(() => {
                            const win = getSnippetPlaybackWindow(
                              activeAttemptIdx,
                              playFromCheckpoint,
                              room.snippetOrigin,
                              audioBuffer?.duration ?? MAX_PREVIEW_SECONDS,
                            );
                            const relStart = Math.max(
                              0,
                              Math.round((win.startSec - win.anchorSec) * 10) / 10,
                            );
                            const relElapsed = Math.max(0, elapsedSec - win.anchorSec);
                            const prefix = room.snippetOrigin === 'hook' ? 'Hook · ' : '';
                            if (effectiveIsPlaying) {
                              return `${prefix}Playing ${relElapsed.toFixed(1)}s / ${activeDurationSec}s${
                                relStart > 0 ? ` (from +${relStart}s)` : ''
                              }`;
                            }
                            return relStart > 0
                              ? `${prefix}+${relStart}s -> ${activeDurationSec}s Ready`
                              : `${prefix}${activeDurationSec}s Snippet Ready`;
                          })()}
                        </div>
                        <div className="text-[11px] text-clay">
                          {room.mode === 'song-timeline'
                            ? 'Place the mystery song on your chronological timeline'
                            : room.mode === 'artist-blitz'
                              ? `Worth ${room.stepIndex === 0 ? 250 : 150} base pts + speed bonus`
                              : `Worth ${
                                  MULTIPLAYER_STEP_POINTS[
                                    room.mode === 'speed-race'
                                      ? Math.min(5, myPlayer?.attemptIndex ?? 0)
                                      : room.stepIndex
                                  ]
                                } base pts`}{' '}
                          ·{' '}
                          {room.stepTimerSec === 0
                            ? room.mode === 'speed-race'
                              ? 'Unlimited · finish 6 steps'
                              : 'Vote Only · no auto-skip'
                            : room.mode === 'speed-race'
                              ? `${room.stepTimerSec}s race`
                              : `${room.stepTimerSec}s limit · Vote Skip anytime`}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {room.mode !== 'song-timeline' && (
                        <button
                          type="button"
                          aria-pressed={playFromCheckpoint}
                          onClick={onToggleCheckpoint}
                          title={
                            playFromCheckpoint
                              ? 'Playing from last checkpoint. Click to start from clip beginning.'
                              : 'Playing from clip beginning. Click to jump straight to new checkpoint audio.'
                          }
                          className={`px-3 py-2.5 rounded-sm border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                            playFromCheckpoint
                              ? 'bg-umber border-terracotta text-cream'
                              : 'bg-mahogany hover:bg-umber border-bronze text-sand hover:text-cream'
                          }`}
                        >
                          <FastForward size={13} aria-hidden="true" />
                          <span>
                            {(() => {
                              const win = getSnippetPlaybackWindow(
                                activeAttemptIdx,
                                playFromCheckpoint,
                                room.snippetOrigin,
                                audioBuffer?.duration ?? MAX_PREVIEW_SECONDS,
                              );
                              const relStart = Math.max(
                                0,
                                Math.round((win.startSec - win.anchorSec) * 10) / 10,
                              );
                              return playFromCheckpoint
                                ? relStart > 0
                                  ? `From +${relStart}s`
                                  : 'Checkpoint'
                                : room.snippetOrigin === 'hook'
                                  ? 'From Hook'
                                  : 'From 0s';
                            })()}
                          </span>
                        </button>
                      )}

                      {room.mode === 'buzz-in' && (
                        <button
                          type="button"
                          disabled={
                            room.phase !== 'playing' ||
                            myPlayer?.roundStatus === 'locked-out' ||
                            myPlayer?.roundStatus === 'skipped' ||
                            myPlayer?.roundStatus === 'solved'
                          }
                          onClick={() => onBuzzIn(room.currentRound)}
                          className="px-5 py-2.5 rounded-sm bg-ochre hover:bg-ochre/90 text-espresso text-sm font-extrabold inline-flex items-center gap-2 transition analog-btn cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <BellRing size={16} aria-hidden="true" />
                          <span>BUZZ IN</span>
                        </button>
                      )}

                      {myPlayer?.roundStatus !== 'solved' &&
                        (() => {
                          const eligiblePlayers = room.players.filter(
                            (p) => p.connected && p.roundStatus !== 'solved',
                          );
                          const skipVotes = eligiblePlayers.filter(
                            (p) => p.roundStatus === 'skipped',
                          ).length;
                          const isSyncOrBuzz =
                            room.mode === 'classic-sync' ||
                            room.mode === 'buzz-in' ||
                            room.mode === 'artist-blitz';
                          const nextDuration =
                            room.mode === 'artist-blitz'
                              ? room.stepIndex === 0
                                ? 7
                                : undefined
                              : room.mode === 'song-timeline'
                                ? undefined
                                : ATTEMPT_DURATIONS[room.stepIndex + 1];
                          const alreadyActedStep =
                            (isSyncOrBuzz || room.mode === 'song-timeline') &&
                            (myPlayer?.roundStatus === 'skipped' ||
                              myPlayer?.roundStatus === 'locked-out' ||
                              myPlayer?.roundStatus === 'wrong' ||
                              myPlayer?.roundStatus === 'artist-match' ||
                              myPlayer?.roundStatus === 'ready');

                          return (
                            <button
                              type="button"
                              disabled={
                                room.phase !== 'playing' ||
                                alreadyActedStep ||
                                (room.mode === 'speed-race' && (myPlayer?.attemptIndex ?? 0) >= 6)
                              }
                              onClick={() => onSkipStep(room.currentRound)}
                              className="px-4 py-2.5 rounded-sm bg-mahogany hover:bg-umber border border-bronze text-xs font-semibold text-sand hover:text-cream inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                            >
                              <SkipForward size={14} aria-hidden="true" />
                              <span>
                                {room.mode === 'speed-race'
                                  ? 'Unlock Next Snippet'
                                  : myPlayer?.roundStatus === 'skipped'
                                    ? `Voted Skip (${skipVotes}/${eligiblePlayers.length})`
                                    : nextDuration !== undefined
                                      ? `Skip -> ${nextDuration}s${
                                          skipVotes > 0
                                            ? ` (${skipVotes}/${eligiblePlayers.length})`
                                            : ''
                                        }`
                                      : `Reveal Song${
                                          skipVotes > 0
                                            ? ` (${skipVotes}/${eligiblePlayers.length})`
                                            : ''
                                        }`}
                              </span>
                            </button>
                          );
                        })()}

                      {isHost && (room.phase === 'playing' || room.phase === 'buzz-window') && (
                        <button
                          type="button"
                          onClick={() => onHostForceSkip(room.currentRound)}
                          title="Host override: advance immediately without waiting on AFK players"
                          className="px-3.5 py-2.5 rounded-sm bg-umber hover:bg-mahogany border border-ochre/45 text-xs font-semibold text-ochre inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <FastForward size={13} aria-hidden="true" />
                          <span>
                            {room.phase === 'buzz-window'
                              ? 'Skip Buzz'
                              : room.mode === 'speed-race'
                                ? 'Force Reveal'
                                : room.stepIndex + 1 >= ATTEMPT_DURATIONS.length
                                  ? 'Force Reveal'
                                  : 'Force Skip'}
                          </span>
                        </button>
                      )}
                    </div>
                  </>
                )}
                </div>
              )}

              {/* Buzz Status Banner */}
              {room.mode === 'buzz-in' && room.phase === 'buzz-window' && (
                <div
                  role="status"
                  className={`rounded-sm px-4 py-3 border text-xs sm:text-sm font-semibold flex items-center justify-between ${
                    room.buzzedPlayerId === myPlayerId
                      ? 'bg-umber border-terracotta text-cream'
                      : 'bg-umber border-ochre text-ochre'
                  }`}
                >
                  <span>
                    {room.buzzedPlayerId === myPlayerId
                      ? `You buzzed in! Submit your guess within ${room.buzzTimeSec}s.`
                      : `${buzzedPlayerName} buzzed in first. Waiting on their guess...`}
                  </span>
                </div>
              )}

              {/* Feedback Banner */}
              {feedback && feedback.roundIndex === room.currentRound && (
                <div
                  role="status"
                  className={`rounded-sm px-4 py-2.5 text-xs font-semibold border ${
                    feedback.status === 'correct'
                      ? 'bg-sage/15 border-sage/50 text-sage'
                      : feedback.status === 'artist-match'
                        ? 'bg-ochre/15 border-ochre/50 text-ochre'
                        : 'bg-rust/15 border-rust/50 text-rust'
                  }`}
                >
                  {feedback.message}
                </div>
              )}

              {/* Guess Area by Mode */}
              {room.mode === 'scale-duel' && room.scaleRound ? (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-ochre">
                      {room.scaleRound.deckLabel} · Unit: {room.scaleRound.unit}
                    </span>
                    {!canCurrentPlayerGuess && (
                      <span className="text-xs font-mono text-sand">
                        Choice Locked · Waiting on room...
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {(
                      [
                        { side: 'left' as const, item: room.scaleRound.left },
                        { side: 'right' as const, item: room.scaleRound.right },
                      ]
                    ).map(({ side, item }) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={!canCurrentPlayerGuess}
                        onClick={() => onSubmitScaleChoice(room.currentRound, side)}
                        className="rounded-sm bg-espresso hover:bg-umber border border-bronze hover:border-terracotta p-5 text-left flex flex-col justify-between gap-3 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <div>
                          <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                            {side === 'left' ? 'Contender A' : 'Contender B'}
                          </span>
                          <h3 className="font-display text-2xl font-normal text-cream mt-1">
                            {item.label}
                          </h3>
                          <p className="text-xs text-sand mt-1">{item.subtitle}</p>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold font-mono text-terracotta-warm">
                          <Check size={14} aria-hidden="true" />
                          <span>Pick Higher {room.scaleRound?.unit}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : room.mode === 'emoji-movies' && room.emojiRound ? (
                <div className="flex flex-col gap-3.5">
                  <div className="rounded-sm bg-espresso border border-brass-taupe p-5 text-center flex flex-col items-center gap-3">
                    <div className="flex items-center gap-2 flex-wrap justify-center">
                      <span className="px-2 py-0.5 rounded-sm bg-umber border border-bronze text-[10px] font-mono uppercase tracking-wider text-ochre">
                        {room.emojiRound.era}
                      </span>
                      <span className="px-2 py-0.5 rounded-sm bg-mahogany border border-brass-taupe text-[10px] font-mono text-sand">
                        {room.emojiRound.year}
                      </span>
                    </div>
                    <div
                      className="text-3xl sm:text-5xl tracking-[0.22em] py-2 select-none"
                      aria-label={`Movie emoji clues: ${room.emojiRound.emojis}`}
                    >
                      {room.emojiRound.emojis}
                    </div>
                    {room.emojiRound.hintUnlocked && room.emojiRound.hint && (
                      <div className="w-full max-w-xl rounded-sm bg-umber/60 border border-ochre/45 px-3.5 py-2 text-xs text-cream flex items-center justify-center gap-2">
                        <HelpCircle size={14} className="text-ochre shrink-0" aria-hidden="true" />
                        <span>{room.emojiRound.hint}</span>
                      </div>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!canCurrentPlayerGuess || !emojiInput.trim()) return;
                      const guess =
                        emojiSuggestions.length > 0 &&
                        emojiSuggestions[0].title.toLowerCase().includes(emojiInput.trim().toLowerCase())
                          ? emojiSuggestions[0].title
                          : emojiInput.trim();
                      onSubmitEmojiGuess(room.currentRound, guess);
                      setEmojiDraft({ roundKey: activeEmojiKey, text: '' });
                    }}
                    className="flex flex-col gap-2"
                  >
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Search
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-clay pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={emojiInput}
                          disabled={!canCurrentPlayerGuess}
                          onChange={(e) =>
                            setEmojiDraft({ roundKey: activeEmojiKey, text: e.target.value })
                          }
                          placeholder={
                            myPlayer?.roundStatus === 'solved'
                              ? 'You already solved this film!'
                              : 'Type movie title...'
                          }
                          className="w-full pl-9 pr-3.5 py-2.5 min-h-[46px] rounded-sm bg-espresso border border-bronze focus:border-terracotta focus:outline-none text-sm text-cream placeholder:text-clay disabled:opacity-50"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={!canCurrentPlayerGuess || !emojiInput.trim()}
                        className="px-5 py-2.5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-espresso text-xs sm:text-sm font-bold cursor-pointer transition analog-btn disabled:opacity-45"
                      >
                        Submit
                      </button>
                    </div>
                    {canCurrentPlayerGuess && emojiSuggestions.length > 0 && (
                      <div className="rounded-sm bg-espresso border border-bronze divide-y divide-brass-taupe/40 overflow-hidden">
                        {emojiSuggestions.map((movie) => (
                          <button
                            key={movie.id}
                            type="button"
                            onClick={() => {
                              onSubmitEmojiGuess(room.currentRound, movie.title);
                              setEmojiDraft({ roundKey: activeEmojiKey, text: '' });
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs text-cream hover:bg-umber flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-semibold">{movie.title}</span>
                            <span className="font-mono text-[11px] text-clay">
                              {movie.era} · {movie.year}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </form>
                </div>
              ) : room.mode === 'artist-blitz' ? (
                <div className="flex flex-col gap-2">
                  <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-ochre">
                    Pick the Artist
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="group" aria-label="Artist choices">
                    {(room.artistChoices ?? []).map((label, idx) => (
                      <button
                        key={label}
                        type="button"
                        disabled={!canCurrentPlayerGuess}
                        onClick={() => onSubmitArtistChoice(room.currentRound, idx)}
                        className="min-h-[52px] px-4 py-3 rounded-sm bg-espresso hover:bg-umber border border-bronze hover:border-terracotta text-left text-sm font-semibold text-cream transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : room.mode === 'song-timeline' ? (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-ochre">
                      Your Chronological Timeline ({(myPlayer?.timelineCards ?? []).length} cards)
                    </span>
                    {!canCurrentPlayerGuess && (
                      <span className="text-xs font-mono text-sand">
                        Choice Locked · Waiting on room...
                      </span>
                    )}
                  </div>
                  {(() => {
                    const cards = myPlayer?.timelineCards ?? [];
                    const slotsSource = cards.map((c) => ({
                      ...c,
                      trackName: c.title,
                      albumName: '',
                      category: 'modern-bollywood' as const,
                    }));
                    return (
                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          disabled={!canCurrentPlayerGuess}
                          onClick={() => onSubmitTimelineSlot(room.currentRound, 0)}
                          className="w-full py-2.5 px-4 rounded-sm border border-dashed border-terracotta/55 bg-espresso hover:bg-umber text-xs font-mono font-bold text-ochre transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          + Place {describeTimelineSlotLabel(slotsSource, 0)}
                        </button>
                        {cards.map((card, idx) => (
                          <div key={`${card.id}-${idx}`} className="flex flex-col gap-2">
                            <div className="rounded-sm bg-espresso border border-brass-taupe px-3.5 py-2.5 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-cream truncate">{card.title}</div>
                                <div className="text-[11px] text-sand truncate">{card.artistName}</div>
                              </div>
                              <span className="px-2.5 py-0.5 rounded-sm bg-umber border border-ochre/45 font-mono text-xs font-bold text-ochre shrink-0">
                                {card.releaseYear}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!canCurrentPlayerGuess}
                              onClick={() => onSubmitTimelineSlot(room.currentRound, idx + 1)}
                              className="w-full py-2.5 px-4 rounded-sm border border-dashed border-terracotta/55 bg-espresso hover:bg-umber text-xs font-mono font-bold text-ochre transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              + Place {describeTimelineSlotLabel(slotsSource, idx + 1)}
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <GuessInput
                  catalog={localCatalog}
                  activeCategory={
                    roomPackIds[0]?.startsWith('custom:')
                      ? 'all-india'
                      : roomPackIds[0] ?? 'all-india'
                  }
                  activeCategories={roomPackIds.filter((id) => !id.startsWith('custom:'))}
                  roomCode={room.code}
                  disabled={!canCurrentPlayerGuess}
                  inputRef={guessInputRef}
                  placeholder={
                    myPlayer?.roundStatus === 'solved'
                      ? 'You already solved this round!'
                      : myPlayer?.roundStatus === 'locked-out'
                        ? 'Cooldown until next snippet (-250 pts penalty)'
                        : room.mode === 'buzz-in' && room.phase !== 'buzz-window'
                          ? 'Hit BUZZ IN first to answer...'
                          : 'Type song title or artist to guess...'
                  }
                  onSelectGuess={(suggestion) => onSubmitGuess(room.currentRound, suggestion)}
                />
              )}
            </div>
          )}

          {room.phase === 'round-reveal' && room.mode === 'scale-duel' && room.scaleRound && (
            <div className="flex flex-col gap-5">
              <div className="rounded-sm bg-espresso border border-terracotta/45 p-4 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-ochre">
                    Round {room.currentRound + 1} Result · {room.scaleRound.deckLabel}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {(
                    [
                      { side: 'left' as const, item: room.scaleRound.left },
                      { side: 'right' as const, item: room.scaleRound.right },
                    ]
                  ).map(({ side, item }) => {
                    const isWinner =
                      room.scaleRound?.winnerSide === 'tie' || room.scaleRound?.winnerSide === side;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-sm border p-4 flex flex-col gap-1.5 ${
                          isWinner
                            ? 'bg-umber border-sage'
                            : 'bg-mahogany border-brass-taupe opacity-85'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-xl text-cream">{item.label}</h3>
                          {isWinner && (
                            <span className="px-2 py-0.5 rounded-sm bg-sage/20 border border-sage/50 text-[10px] font-mono font-bold text-sage uppercase">
                              {room.scaleRound?.winnerSide === 'tie' ? 'Tie' : 'Higher'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-sand">{item.subtitle}</p>
                        {typeof item.value === 'number' && (
                          <div className="font-mono text-lg font-bold text-terracotta-warm mt-1">
                            {formatMetricValue(item.value, room.scaleRound?.unit ?? '')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-sand">
                  Next round starts automatically when timer finishes.
                </span>
                {isHost && (
                  <button
                    type="button"
                    onClick={onNextRound}
                    className="py-2.5 px-5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-xs sm:text-sm font-bold text-espresso inline-flex items-center gap-1.5 cursor-pointer transition analog-btn"
                  >
                    <span>
                      {room.currentRound + 1 >= room.totalRounds ? 'See Final Podium' : 'Next Round'}
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          {room.phase === 'round-reveal' && room.mode === 'emoji-movies' && room.emojiRound && (
            <div className="flex flex-col gap-5">
              <div className="rounded-sm bg-espresso border border-terracotta/45 p-5 flex flex-col items-center text-center gap-2.5">
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-ochre">
                  Round {room.currentRound + 1} Answer · {room.emojiRound.era} ({room.emojiRound.year})
                </span>
                <div className="text-3xl tracking-[0.2em]">{room.emojiRound.emojis}</div>
                <h2 className="font-display text-2xl font-normal text-cream mt-1">
                  {room.emojiRound.revealedTitle}
                </h2>
                {room.emojiRound.hint && (
                  <p className="text-xs text-sand max-w-lg">{room.emojiRound.hint}</p>
                )}
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-sand">
                  Next round starts automatically when timer finishes.
                </span>
                {isHost && (
                  <button
                    type="button"
                    onClick={onNextRound}
                    className="py-2.5 px-5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-xs sm:text-sm font-bold text-espresso inline-flex items-center gap-1.5 cursor-pointer transition analog-btn"
                  >
                    <span>
                      {room.currentRound + 1 >= room.totalRounds ? 'See Final Podium' : 'Next Round'}
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          {room.phase === 'round-reveal' && room.revealedTrack && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col sm:flex-row items-center gap-4 rounded-sm bg-espresso border border-terracotta/45 p-4">
                {room.revealedTrack.artworkUrl && (
                  <img
                    src={room.revealedTrack.artworkUrl}
                    alt={`${room.revealedTrack.title} cover art`}
                    className="w-20 h-20 rounded-sm object-cover shrink-0 border border-brass-taupe"
                  />
                )}
                <div className="flex-1 min-w-0 text-center sm:text-left">
                  <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                    <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-ochre">
                      Round {room.currentRound + 1} Answer
                    </span>
                    {room.revealedTrack.releaseYear && (
                      <span className="px-2 py-0.5 rounded-sm bg-umber border border-ochre/45 font-mono text-xs font-bold text-ochre">
                        {room.revealedTrack.releaseYear}
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-xl font-normal text-cream truncate mt-0.5">
                    {room.revealedTrack.title}
                  </h2>
                  <p className="text-sm text-sand truncate">{room.revealedTrack.artistName}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {audioBuffer && (
                    <button
                      type="button"
                      onClick={togglePlayback}
                      className="px-3.5 py-2 rounded-sm bg-mahogany hover:bg-umber border border-bronze text-xs font-semibold text-cream inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {effectiveIsPlaying ? (
                        <Pause size={14} aria-hidden="true" />
                      ) : (
                        <Play size={14} aria-hidden="true" />
                      )}
                      <span>{effectiveIsPlaying ? 'Stop' : 'Play 30s'}</span>
                    </button>
                  )}
                  {room.revealedTrack.appleMusicUrl && (
                    <a
                      href={room.revealedTrack.appleMusicUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2 rounded-sm bg-mahogany hover:bg-umber border border-bronze text-xs font-semibold text-ochre inline-flex items-center gap-1.5"
                    >
                      <span>Apple Music</span>
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-sand">
                  Next round starts automatically when timer finishes.
                </span>
                {isHost && (
                  <button
                    type="button"
                    onClick={onNextRound}
                    className="py-2.5 px-5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-xs sm:text-sm font-bold text-espresso inline-flex items-center gap-1.5 cursor-pointer transition analog-btn"
                  >
                    <span>
                      {room.currentRound + 1 >= room.totalRounds ? 'See Final Podium' : 'Next Round'}
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          {room.phase === 'finished' && (
            <div className="flex flex-col gap-5">
              <div className="flex items-center gap-2.5">
                <Trophy size={22} className="text-ochre" aria-hidden="true" />
                <h1 className="font-display text-2xl font-normal text-cream">Final Standings</h1>
              </div>

              {room.teamMode && (
                <div className="grid grid-cols-2 gap-3">
                  <div
                    className={`rounded-sm border p-3.5 flex items-center justify-between ${
                      teamTotals.cyan >= teamTotals.amber
                        ? 'bg-umber border-terracotta'
                        : 'bg-espresso border-brass-taupe'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-mono font-bold uppercase text-terracotta-warm">
                        Team Terracotta
                      </div>
                      {teamTotals.cyan > teamTotals.amber && (
                        <div className="text-[10px] font-mono text-sage mt-0.5">
                          WINNERS
                        </div>
                      )}
                    </div>
                    <div className="font-mono text-lg font-extrabold text-cream">
                      {teamTotals.cyan} pts
                    </div>
                  </div>
                  <div
                    className={`rounded-sm border p-3.5 flex items-center justify-between ${
                      teamTotals.amber >= teamTotals.cyan
                        ? 'bg-umber border-ochre'
                        : 'bg-espresso border-brass-taupe'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-mono font-bold uppercase text-ochre">
                        Team Ochre
                      </div>
                      {teamTotals.amber > teamTotals.cyan && (
                        <div className="text-[10px] font-mono text-sage mt-0.5">
                          WINNERS
                        </div>
                      )}
                    </div>
                    <div className="font-mono text-lg font-extrabold text-cream">
                      {teamTotals.amber} pts
                    </div>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto rounded-sm border border-brass-taupe">
                <table className="w-full text-left text-xs sm:text-sm">
                  <caption className="visually-hidden">Final multiplayer room standings</caption>
                  <thead className="bg-espresso text-clay font-mono text-[11px] uppercase">
                    <tr>
                      <th scope="col" className="px-4 py-2.5">Rank</th>
                      <th scope="col" className="px-4 py-2.5">Player</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brass-taupe/70">
                    {sortedPlayers.map((player, idx) => (
                      <tr
                        key={player.id}
                        className={player.id === myPlayerId ? 'bg-umber' : ''}
                      >
                        <td className="px-4 py-3 font-mono font-bold text-terracotta-warm">
                          #{idx + 1}
                        </td>
                        <td className="px-4 py-3 font-semibold text-cream">
                          {player.name}
                          {player.id === myPlayerId && (
                            <span className="ml-2 text-[10px] font-mono text-ochre">
                              (You)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-cream">
                          {player.score} pts
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="py-2.5 px-4 rounded-sm bg-espresso hover:bg-umber border border-bronze text-xs font-semibold text-sand hover:text-cream cursor-pointer"
                >
                  Back to Lobby
                </button>
                {isHost && (
                  <button
                    type="button"
                    onClick={onPlayAgain}
                    className="py-2.5 px-5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-xs sm:text-sm font-bold text-espresso inline-flex items-center gap-1.5 cursor-pointer transition analog-btn"
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                    <span>Play Again (Keep Room)</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* RIGHT SCOREBOARD ROSTER */}
        <aside
          aria-label="Room Players and Scores"
          className="rounded-sm bg-mahogany border border-brass-taupe p-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between pb-2 border-b border-brass-taupe">
            <h2 className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-sand flex items-center gap-1.5">
              <Users size={14} className="text-ochre" aria-hidden="true" />
              <span>Players ({room.players.length})</span>
            </h2>
            <Award size={14} className="text-ochre" aria-hidden="true" />
          </div>

          {room.teamMode && (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-sm bg-espresso border border-terracotta/50 px-2.5 py-2 flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold uppercase text-terracotta-warm">
                  Terracotta
                </span>
                <span className="font-mono text-xs font-extrabold text-cream">
                  {teamTotals.cyan}
                </span>
              </div>
              <div className="rounded-sm bg-espresso border border-ochre/50 px-2.5 py-2 flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold uppercase text-ochre">
                  Ochre
                </span>
                <span className="font-mono text-xs font-extrabold text-cream">
                  {teamTotals.amber}
                </span>
              </div>
            </div>
          )}

          <ul className="flex flex-col gap-2">
            {sortedPlayers.map((player) => (
              <li
                key={player.id}
                className={`rounded-sm border px-3 py-2.5 flex flex-col gap-1.5 ${
                  player.id === myPlayerId
                    ? 'bg-umber border-terracotta'
                    : 'bg-espresso border-brass-taupe'
                } ${!player.connected ? 'opacity-55' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {room.teamMode && (
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          player.team === 'amber' ? 'bg-ochre' : 'bg-terracotta'
                        }`}
                        title={player.team === 'amber' ? 'Team Ochre' : 'Team Terracotta'}
                      />
                    )}
                    {player.isHost && (
                      <Crown
                        size={13}
                        className="text-ochre shrink-0"
                        aria-label="Host"
                      />
                    )}
                    <span className="text-xs font-semibold text-cream truncate">
                      {player.name}
                    </span>
                    {player.id === myPlayerId && (
                      <span className="text-[10px] font-mono text-ochre">(you)</span>
                    )}
                  </div>
                  <span className="font-mono text-xs font-bold text-cream shrink-0">
                    {player.score}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  {renderPlayerStatusBadge(player)}
                  <div className="flex items-center gap-2">
                    {player.roundPointsDelta !== 0 && (
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          player.roundPointsDelta > 0 ? 'text-sage' : 'text-rust'
                        }`}
                      >
                        {player.roundPointsDelta > 0
                          ? `+${player.roundPointsDelta}`
                          : player.roundPointsDelta}
                      </span>
                    )}
                    {isHost && player.id !== myPlayerId && (
                      confirmKickId === player.id ? (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Confirm kick ${player.name}`}
                            onClick={() => {
                              setConfirmKickId(null);
                              onKickPlayer(player.id);
                            }}
                            className="px-2 py-0.5 rounded-sm bg-rust/20 hover:bg-rust/35 border border-rust/50 text-[10px] font-semibold text-cream cursor-pointer"
                          >
                            Kick
                          </button>
                          <button
                            type="button"
                            aria-label={`Cancel kicking ${player.name}`}
                            onClick={() => setConfirmKickId(null)}
                            className="px-1.5 py-0.5 rounded-sm bg-mahogany hover:bg-umber text-[10px] text-sand cursor-pointer"
                          >
                            No
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Kick ${player.name}`}
                          title={`Remove ${player.name} from room`}
                          onClick={() => setConfirmKickId(player.id)}
                          className="p-1 rounded-sm text-clay hover:text-rust hover:bg-rust/15 transition cursor-pointer"
                        >
                          <UserX size={13} aria-hidden="true" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
