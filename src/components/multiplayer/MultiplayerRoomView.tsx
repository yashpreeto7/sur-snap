import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Award,
  BellRing,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  FastForward,
  Flame,
  Globe,
  Lock,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Trophy,
  UserX,
  Users,
} from 'lucide-react';
import { BUILTIN_PACK_COUNTS, CATEGORIES } from '../../data/categories';
import {
  getCachedCatalogTracks,
  loadBuiltinPacksForIds,
  scheduleIdleCatalogPreload,
} from '../../data/catalogClient';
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
import type { DeepDiveVariant } from '../../utils/arcade/deepDiveEngine';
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
  onSubmitDeepDiveAnswer: (roundIndex: number, text: string) => void;
  onSwitchTeam: (team: TeamId) => void;
  onSkipStep: (roundIndex: number) => void;
  onHostForceSkip: (roundIndex: number) => void;
  onKickPlayer: (targetPlayerId: string) => void;
  onBuzzIn: (roundIndex: number) => void;
  onToggleCheckpoint: () => void;
  onNextRound: () => void;
  onPlayAgain: () => void;
  onLeaveRoom: () => void;
}

const MODE_LABELS: Record<RoomMode, string> = {
  'classic-sync': 'Classic Sync',
  'speed-race': 'Speed Race',
  'buzz-in': 'Buzz-In',
  'artist-blitz': 'Artist Blitz',
  'song-timeline': 'Song Timeline',
  'deep-dive': 'Deep Dive (Krillion)',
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
        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-cyanNeon-500/15 hover:bg-cyanNeon-500/25 border border-cyanNeon-400/40 text-xs font-semibold text-cyanNeon-200 inline-flex items-center gap-1.5 transition cursor-pointer"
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
              ? 'text-rose-300 opacity-100'
              : 'text-emerald-300 opacity-100'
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
        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/40 text-emerald-300">
          <Check size={11} aria-hidden="true" />
          Solved
        </span>
      );
    case 'artist-match':
      return (
        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/40 text-amber-300">
          Artist ~
        </span>
      );
    case 'locked-out':
      return (
        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-400/40 text-rose-300">
          Step Lock
        </span>
      );
    case 'wrong':
      return (
        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/10 border border-rose-400/30 text-rose-300">
          Missed
        </span>
      );
    case 'skipped':
      return (
        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/15 text-slate-300">
          Skipped
        </span>
      );
    case 'ready':
      return (
        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-cyanNeon-500/15 border border-cyanNeon-400/35 text-cyanNeon-300">
          Locked / Ready
        </span>
      );
    default:
      return (
        <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-slate-400">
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
  onSubmitDeepDiveAnswer,
  onSwitchTeam,
  onSkipStep,
  onHostForceSkip,
  onKickPlayer,
  onBuzzIn,
  onToggleCheckpoint,
  onNextRound,
  onPlayAgain,
  onLeaveRoom,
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
  const [deepDiveDraft, setDeepDiveDraft] = useState<{ round: number; text: string }>({
    round: 0,
    text: '',
  });
  const deepDiveText = deepDiveDraft.round === room.currentRound ? deepDiveDraft.text : '';
  const [racePicked, setRacePicked] = useState<{
    round: number;
    atAttempt: number;
    step: number;
  } | null>(null);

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
    if (!audioUrl || room.phase === 'lobby' || room.phase === 'finished') {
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
  }, [room.audioUrl, room.currentRound, room.phase, audioEngine, fetchAndSyncAudio, loadedAudio]);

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
    if (room.mode === 'speed-race' || room.mode === 'deep-dive') return;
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
      room.mode === 'deep-dive'
    ) {
      return (
        myPlayer.roundStatus !== 'skipped' &&
        myPlayer.roundStatus !== 'wrong' &&
        myPlayer.roundStatus !== 'artist-match' &&
        myPlayer.roundStatus !== 'ready'
      );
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
      <div className="rounded-2xl bg-[#0E121C]/90 border border-white/[0.08] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-cyanNeon-500/15 border border-cyanNeon-400/40">
            <span
              className="font-mono text-sm font-bold tracking-[0.2em] text-cyanNeon-200 select-all"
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
              className="p-1 rounded-lg hover:bg-cyanNeon-400/20 text-cyanNeon-200/80 hover:text-white transition cursor-pointer"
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
            className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2.5 py-1 rounded-lg border ${
              room.isPublic
                ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-300'
                : 'bg-white/[0.05] border-white/10 text-slate-300'
            }`}
          >
            {room.isPublic ? (
              <Globe size={12} aria-hidden="true" />
            ) : (
              <Lock size={12} aria-hidden="true" />
            )}
            <span>{room.isPublic ? 'Public' : 'Private'}</span>
          </span>
          <span className="text-xs font-semibold text-white bg-white/[0.06] border border-white/10 px-2.5 py-1 rounded-lg">
            {MODE_LABELS[room.mode]}
          </span>
          {room.teamMode && (
            <span className="text-[11px] font-mono font-semibold text-cyanNeon-200 bg-cyanNeon-500/15 border border-cyanNeon-400/35 px-2 py-0.5 rounded-lg">
              2 Teams
            </span>
          )}
          {room.snippetOrigin === 'hook' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-amber-200 bg-amber-500/15 border border-amber-400/35 px-2 py-0.5 rounded-lg">
              <Flame size={11} aria-hidden="true" />
              <span>Hook ~14s</span>
            </span>
          )}
          <span className="text-xs text-slate-300 truncate max-w-[200px]">
            {room.packName}
          </span>
          {room.phase !== 'lobby' && (
            <span className="text-xs font-mono font-semibold text-cyanNeon-300">
              Round {Math.min(room.currentRound + 1, room.totalRounds)} / {room.totalRounds}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {remainingSeconds !== null && room.phase !== 'lobby' && room.phase !== 'finished' && (
            <div
              className={`px-3 py-1 rounded-xl font-mono text-xs font-bold border ${
                remainingSeconds <= 5
                  ? 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                  : 'bg-[#131722] border-white/10 text-cyanNeon-200'
              }`}
              aria-label={`${remainingSeconds} seconds remaining`}
            >
              {remainingSeconds}s
            </div>
          )}

          <button
            type="button"
            onClick={onLeaveRoom}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-rose-500/15 border border-white/10 hover:border-rose-400/40 text-xs font-semibold text-slate-300 hover:text-rose-200 inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <LogOut size={14} aria-hidden="true" />
            <span>Leave</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/12 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200"
        >
          {errorMessage}
        </div>
      )}

      {room.notice && (
        <div
          role="status"
          className="rounded-xl bg-cyanNeon-500/10 border border-cyanNeon-400/30 px-4 py-2.5 text-xs text-cyanNeon-200"
        >
          {room.notice}
        </div>
      )}

      {/* Main Split: Stage + Live Scoreboard */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4 items-start">
        {/* LEFT GAME STAGE */}
        <section className="rounded-2xl bg-[#0E121C]/90 border border-white/[0.08] p-5 sm:p-6 flex flex-col gap-5">
          {room.phase === 'lobby' && (
            <div className="flex flex-col gap-5">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
                  Waiting Room
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Share the invite link with friends. Once everyone joins, the host starts the match.
                </p>
              </div>

              {isHost ? (
                <div className="flex flex-col gap-3 rounded-xl bg-[#090B11] border border-white/[0.08] p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="lobby-mode" className="text-[11px] font-semibold text-slate-300">
                        Mode
                      </label>
                      <select
                        id="lobby-mode"
                        value={room.mode}
                        onChange={(e) =>
                          onUpdateSettings({
                            mode: e.target.value as RoomMode,
                            packId: room.packId,
                            packIds: roomPackIds,
                            packName: room.packName,
                            roundCount: room.roundCount,
                            stepTimerSec: room.stepTimerSec,
                            buzzTimeSec: room.buzzTimeSec,
                            teamMode: room.teamMode,
                            snippetOrigin: room.snippetOrigin,
                          })
                        }
                        className="px-3 py-2 rounded-lg bg-[#131722] border border-white/10 text-xs text-white"
                      >
                        <option value="classic-sync">Classic Sync</option>
                        <option value="speed-race">Speed Race</option>
                        <option value="buzz-in">Buzz-In</option>
                        <option value="artist-blitz">Artist Blitz</option>
                        <option value="song-timeline">Song Timeline</option>
                        <option value="deep-dive">Deep Dive (Krillion)</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="lobby-rounds" className="text-[11px] font-semibold text-slate-300">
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
                        className="px-3 py-2 rounded-lg bg-[#131722] border border-white/10 text-xs text-white"
                      >
                        <option value={5}>5 Rounds</option>
                        <option value={10}>10 Rounds</option>
                        <option value={15}>15 Rounds</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="lobby-step-timer" className="text-[11px] font-semibold text-slate-300">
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
                        className="px-3 py-2 rounded-lg bg-[#131722] border border-white/10 text-xs text-white"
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
                        <label htmlFor="lobby-buzz-time" className="text-[11px] font-semibold text-slate-300">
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
                          className="px-3 py-2 rounded-lg bg-[#131722] border border-white/10 text-xs text-white"
                        >
                          {BUZZ_TIME_PRESETS.map((sec) => (
                            <option key={sec} value={sec}>
                              {sec}s
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {room.mode === 'deep-dive' ? (
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="lobby-dd-variant" className="text-[11px] font-semibold text-slate-300">
                        Deep Dive Scoring Rule
                      </label>
                      <select
                        id="lobby-dd-variant"
                        value={room.deepDiveVariant}
                        onChange={(e) =>
                          onUpdateSettings({
                            mode: room.mode,
                            packId: room.packId,
                            packIds: roomPackIds,
                            packName: room.packName,
                            roundCount: room.roundCount,
                            stepTimerSec: room.stepTimerSec,
                            buzzTimeSec: room.buzzTimeSec,
                            deepDiveVariant: e.target.value as DeepDiveVariant,
                          })
                        }
                        className="px-3 py-2 rounded-lg bg-[#131722] border border-white/10 text-xs text-white max-w-xs"
                      >
                        <option value="deep-dive">Deep Dive (Rare = Higher, Collision = -50%)</option>
                        <option value="crowd-pleaser">Crowd Pleaser (Popular #1 = 1000 pts)</option>
                      </select>
                    </div>
                  ) : (
                    <PackMultiPicker
                      categories={CATEGORIES}
                      packCounts={BUILTIN_PACK_COUNTS}
                      customPlaylists={customPlaylists}
                      selectedPackIds={roomPackIds}
                      onChange={handleLobbyPackChange}
                    />
                  )}

                  <fieldset className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#131722]/70 border border-white/[0.07] px-3 py-2.5">
                    <legend className="text-[11px] font-semibold text-slate-300 px-1">
                      Room Visibility
                    </legend>
                    <p className="text-[11px] text-slate-400">
                      {room.isPublic
                        ? 'Listed in Open Public Rooms so any player can join.'
                        : 'Hidden from public browser — friends join by link or code.'}
                    </p>
                    <div className="flex items-center gap-2">
                      {[
                        { value: false, label: 'Private' },
                        { value: true, label: 'Public' },
                      ].map((opt) => {
                        const checked = room.isPublic === opt.value;
                        const visId = `lobby-vis-${opt.value ? 'public' : 'private'}`;
                        return (
                          <label
                            key={visId}
                            htmlFor={visId}
                            className={`px-3 py-1.5 min-h-[36px] rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition focus-within:outline-2 focus-within:outline-cyanNeon-400 focus-within:outline-offset-2 ${
                              checked
                                ? 'bg-cyanNeon-500/20 border-cyanNeon-400 text-cyanNeon-200'
                                : 'bg-[#090B11] border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            <input
                              id={visId}
                              type="radio"
                              name="lobbyVisibility"
                              checked={checked}
                              onChange={() =>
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
                              className="visually-hidden"
                            />
                            {opt.value ? (
                              <Globe size={12} aria-hidden="true" />
                            ) : (
                              <Lock size={12} aria-hidden="true" />
                            )}
                            <span>{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <fieldset className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#131722]/70 border border-white/[0.07] px-3 py-2.5">
                      <legend className="text-[11px] font-semibold text-slate-300 px-1">
                        Teams
                      </legend>
                      <div className="flex items-center gap-2">
                        {[
                          { val: false, label: 'Free-for-All' },
                          { val: true, label: '2 Teams' },
                        ].map((opt) => {
                          const checked = room.teamMode === opt.val;
                          const tid = `lobby-team-${opt.val ? 'yes' : 'no'}`;
                          return (
                            <label
                              key={tid}
                              htmlFor={tid}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                                checked
                                  ? 'bg-cyanNeon-500/20 border-cyanNeon-400 text-cyanNeon-200'
                                  : 'bg-[#090B11] border-white/10 text-slate-400 hover:text-white'
                              }`}
                            >
                              <input
                                id={tid}
                                type="radio"
                                name="lobbyTeamMode"
                                checked={checked}
                                onChange={() =>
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
                                className="visually-hidden"
                              />
                              <span>{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>

                    <fieldset className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#131722]/70 border border-white/[0.07] px-3 py-2.5">
                      <legend className="text-[11px] font-semibold text-slate-300 px-1">
                        Audio Start
                      </legend>
                      <div className="flex items-center gap-2">
                        {(
                          [
                            { val: 'intro', label: 'Intro (0s)' },
                            { val: 'hook', label: 'Hook (~14s)' },
                          ] as const
                        ).map((opt) => {
                          const checked = room.snippetOrigin === opt.val;
                          const oid = `lobby-origin-${opt.val}`;
                          return (
                            <label
                              key={oid}
                              htmlFor={oid}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                                checked
                                  ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                                  : 'bg-[#090B11] border-white/10 text-slate-400 hover:text-white'
                              }`}
                            >
                              <input
                                id={oid}
                                type="radio"
                                name="lobbyOrigin"
                                checked={checked}
                                onChange={() =>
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
                                className="visually-hidden"
                              />
                              <span>{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-[#090B11] border border-white/[0.08] p-4 flex flex-wrap gap-4 text-xs text-slate-300">
                  <div>
                    <span className="text-slate-500">Mode:</span>{' '}
                    <strong className="text-white">{MODE_LABELS[room.mode]}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Pack:</span>{' '}
                    <strong className="text-white">{room.packName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Rounds:</span>{' '}
                    <strong className="text-white">{room.roundCount}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Timer:</span>{' '}
                    <strong className="text-white">
                      {room.stepTimerSec === 0 ? 'Vote Only (∞)' : `${room.stepTimerSec}s`}
                    </strong>
                  </div>
                  {room.mode === 'buzz-in' && (
                    <div>
                      <span className="text-slate-500">Buzz Time:</span>{' '}
                      <strong className="text-white">{room.buzzTimeSec}s</strong>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500">Format:</span>{' '}
                    <strong className="text-white">
                      {room.teamMode ? '2 Teams (Cyan vs Amber)' : 'Free-for-All'}
                    </strong>
                  </div>
                  {room.mode === 'deep-dive' ? (
                    <div>
                      <span className="text-slate-500">Rule:</span>{' '}
                      <strong className="text-white">
                        {room.deepDiveVariant === 'crowd-pleaser'
                          ? 'Crowd Pleaser'
                          : 'Deep Dive (Collision -50%)'}
                      </strong>
                    </div>
                  ) : (
                    <div>
                      <span className="text-slate-500">Clip Start:</span>{' '}
                      <strong className="text-white">
                        {room.snippetOrigin === 'hook' ? 'Hook (~14s)' : 'Intro (0s)'}
                      </strong>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-xs text-slate-400">
                    {room.players.length} player{room.players.length === 1 ? '' : 's'} connected.
                  </p>
                  {room.teamMode && (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSwitchTeam('cyan')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                          myPlayer?.team !== 'amber'
                            ? 'bg-cyanNeon-500/20 border-cyanNeon-400 text-cyanNeon-200'
                            : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        Team Cyan
                      </button>
                      <button
                        type="button"
                        onClick={() => onSwitchTeam('amber')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                          myPlayer?.team === 'amber'
                            ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                            : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        Team Amber
                      </button>
                    </div>
                  )}
                </div>
                {isHost ? (
                  <button
                    type="button"
                    onClick={onStartMatch}
                    className="py-3 px-6 rounded-xl tactile-play-btn text-sm font-bold text-[#061018] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Play size={16} fill="currentColor" aria-hidden="true" />
                    <span>Start Match</span>
                  </button>
                ) : (
                  <span className="text-xs font-mono text-cyanNeon-300">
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
              {/* Snippet Progress Boxes */}
              {room.mode === 'artist-blitz' ? (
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
                        className={`h-14 rounded-xl border font-mono text-xs font-bold transition flex flex-col items-center justify-center ${
                          isActive
                            ? 'bg-cyanNeon-500/20 border-cyanNeon-400 text-white shadow-[0_0_20px_-4px_rgba(6,182,212,0.4)]'
                            : isUnlocked
                              ? 'bg-[#131722] border-white/15 text-slate-200 hover:border-cyanNeon-400/50 cursor-pointer'
                              : 'bg-[#0A0C12] border-white/[0.06] text-slate-600 cursor-default'
                        }`}
                      >
                        <span>{item.dur}s</span>
                        <span className="text-[9px] font-normal text-slate-400">{item.pts} pts</span>
                      </button>
                    );
                  })}
                </div>
              ) : room.mode !== 'song-timeline' && room.mode !== 'deep-dive' ? (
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
                        className={`h-14 rounded-xl border font-mono text-xs font-bold transition flex flex-col items-center justify-center ${
                          isActive
                            ? 'bg-cyanNeon-500/20 border-cyanNeon-400 text-white shadow-[0_0_20px_-4px_rgba(6,182,212,0.4)]'
                            : isUnlocked
                              ? 'bg-[#131722] border-white/15 text-slate-200 hover:border-cyanNeon-400/50 cursor-pointer'
                              : 'bg-[#0A0C12] border-white/[0.06] text-slate-600 cursor-default'
                        }`}
                      >
                        <span>{dur}s</span>
                        <span className="text-[9px] font-normal text-slate-400">
                          {MULTIPLAYER_STEP_POINTS[idx]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {/* Audio Loader / Player Controls */}
              <div className="rounded-xl bg-[#090B11] border border-white/[0.08] p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                {audioLoadError ? (
                  <div className="flex items-center justify-between gap-3 w-full text-xs text-rose-300">
                    <span>{audioLoadError}</span>
                    {room.audioUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setAudioError(null);
                          void fetchAndSyncAudio(room.audioUrl!, room.currentRound);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                ) : room.phase === 'loading-round' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 w-full text-xs text-slate-300">
                    <div className="flex items-center gap-3">
                      <span className="w-4 h-4 rounded-full border-2 border-white/15 border-t-cyanNeon-400 animate-spin" />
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
                        className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FastForward size={13} aria-hidden="true" />
                        <span>Force Start Round</span>
                      </button>
                    )}
                  </div>
                ) : room.mode === 'deep-dive' ? (
                  <div className="flex flex-col gap-3 w-full">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.12em] text-cyanNeon-300">
                        <Anchor size={13} aria-hidden="true" />
                        <span>
                          {room.deepDivePrompt?.category ?? 'Trivia'} ·{' '}
                          {room.deepDiveVariant === 'crowd-pleaser'
                            ? 'Crowd Pleaser (Pick #1 Common)'
                            : 'Krillion (Rarer = Higher, Same Pick = -50%)'}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">
                        {room.deepDivePrompt?.totalAnswers ?? 0} charted answers
                      </span>
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-snug">
                      {room.deepDivePrompt?.prompt ?? 'Loading prompt...'}
                    </h2>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-xs text-slate-400">
                        {myPlayer?.roundStatus === 'ready'
                          ? 'Answer locked! Waiting for the rest of the room...'
                          : myPlayer?.roundStatus === 'skipped'
                            ? 'Skipped — waiting for reveal...'
                            : 'Everyone types simultaneously before timer ends.'}
                      </span>
                      <div className="flex items-center gap-2">
                        {myPlayer?.roundStatus !== 'ready' &&
                          myPlayer?.roundStatus !== 'skipped' && (
                            <button
                              type="button"
                              onClick={() => onSkipStep(room.currentRound)}
                              className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
                            >
                              Skip
                            </button>
                          )}
                        {isHost && (
                          <button
                            type="button"
                            onClick={() => onHostForceSkip(room.currentRound)}
                            className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-semibold text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FastForward size={12} aria-hidden="true" />
                            <span>Force Reveal</span>
                          </button>
                        )}
                      </div>
                    </div>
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
                        className="w-12 h-12 rounded-full tactile-play-btn flex items-center justify-center text-[#061018] cursor-pointer disabled:opacity-50"
                      >
                        {effectiveIsPlaying ? (
                          <Pause size={20} fill="currentColor" aria-hidden="true" />
                        ) : (
                          <Play size={20} fill="currentColor" className="ml-0.5" aria-hidden="true" />
                        )}
                      </button>
                      <div>
                        <div className="text-xs font-bold text-white">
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
                              ? `${prefix}+${relStart}s → ${activeDurationSec}s Ready`
                              : `${prefix}${activeDurationSec}s Snippet Ready`;
                          })()}
                        </div>
                        <div className="text-[11px] text-slate-400">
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
                          className={`px-3 py-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                            playFromCheckpoint
                              ? 'bg-cyanNeon-500/15 border-cyanNeon-400/50 text-cyanNeon-200 hover:bg-cyanNeon-500/25'
                              : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-slate-300'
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
                          className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#140E02] text-sm font-extrabold inline-flex items-center gap-2 shadow-[0_0_24px_-4px_rgba(251,191,36,0.55)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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
                              className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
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
                          className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-semibold text-amber-200 inline-flex items-center gap-1.5 transition cursor-pointer"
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

              {/* Buzz Status Banner */}
              {room.mode === 'buzz-in' && room.phase === 'buzz-window' && (
                <div
                  role="status"
                  className={`rounded-xl px-4 py-3 border text-xs sm:text-sm font-semibold flex items-center justify-between ${
                    room.buzzedPlayerId === myPlayerId
                      ? 'bg-cyanNeon-500/15 border-cyanNeon-400/50 text-cyanNeon-200'
                      : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                  }`}
                >
                  <span>
                    {room.buzzedPlayerId === myPlayerId
                      ? `You buzzed in! Submit your guess within ${room.buzzTimeSec}s.`
                      : `${buzzedPlayerName} buzzed in first — waiting on their guess...`}
                  </span>
                </div>
              )}

              {/* Feedback Banner */}
              {feedback && feedback.roundIndex === room.currentRound && (
                <div
                  role="status"
                  className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
                    feedback.status === 'correct'
                      ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                      : feedback.status === 'artist-match'
                        ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                        : 'bg-rose-500/15 border-rose-400/45 text-rose-200'
                  }`}
                >
                  {feedback.message}
                </div>
              )}

              {/* Guess Area by Mode */}
              {room.mode === 'artist-blitz' ? (
                <div className="flex flex-col gap-2">
                  <div className="text-xs font-mono uppercase tracking-[0.12em] text-fuchsia-300">
                    Pick the Artist
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="group" aria-label="Artist choices">
                    {(room.artistChoices ?? []).map((label, idx) => (
                      <button
                        key={label}
                        type="button"
                        disabled={!canCurrentPlayerGuess}
                        onClick={() => onSubmitArtistChoice(room.currentRound, idx)}
                        className="min-h-[52px] px-4 py-3 rounded-xl bg-[#090B11] hover:bg-fuchsia-500/15 border border-white/[0.12] hover:border-fuchsia-400/55 text-left text-sm font-semibold text-white transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : room.mode === 'song-timeline' ? (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono uppercase tracking-[0.12em] text-amber-300">
                      Your Chronological Timeline ({(myPlayer?.timelineCards ?? []).length} cards)
                    </span>
                    {!canCurrentPlayerGuess && (
                      <span className="text-xs font-mono text-cyanNeon-300">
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
                          className="w-full py-2.5 px-4 rounded-xl border border-dashed border-cyanNeon-400/45 bg-cyanNeon-500/[0.08] hover:bg-cyanNeon-500/[0.2] text-xs font-mono font-bold text-cyanNeon-200 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          + Place {describeTimelineSlotLabel(slotsSource, 0)}
                        </button>
                        {cards.map((card, idx) => (
                          <div key={`${card.id}-${idx}`} className="flex flex-col gap-2">
                            <div className="rounded-xl bg-[#090B11] border border-white/[0.08] px-3.5 py-2.5 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">{card.title}</div>
                                <div className="text-[11px] text-slate-400 truncate">{card.artistName}</div>
                              </div>
                              <span className="px-2.5 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/40 font-mono text-xs font-bold text-amber-300 shrink-0">
                                {card.releaseYear}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!canCurrentPlayerGuess}
                              onClick={() => onSubmitTimelineSlot(room.currentRound, idx + 1)}
                              className="w-full py-2.5 px-4 rounded-xl border border-dashed border-cyanNeon-400/45 bg-cyanNeon-500/[0.08] hover:bg-cyanNeon-500/[0.2] text-xs font-mono font-bold text-cyanNeon-200 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              + Place {describeTimelineSlotLabel(slotsSource, idx + 1)}
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              ) : room.mode === 'deep-dive' ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!canCurrentPlayerGuess || !deepDiveText.trim()) return;
                    onSubmitDeepDiveAnswer(room.currentRound, deepDiveText.trim());
                  }}
                  className="flex flex-col sm:flex-row gap-2.5"
                >
                  <input
                    type="text"
                    disabled={!canCurrentPlayerGuess}
                    value={deepDiveText}
                    onChange={(e) =>
                      setDeepDiveDraft({ round: room.currentRound, text: e.target.value })
                    }
                    placeholder={
                      myPlayer?.roundStatus === 'ready'
                        ? 'Answer locked in! Waiting on other players...'
                        : myPlayer?.roundStatus === 'skipped'
                          ? 'Round skipped — waiting on room reveal'
                          : room.deepDiveVariant === 'crowd-pleaser'
                            ? 'Type the #1 most obvious answer...'
                            : 'Type a valid rare answer nobody else picks...'
                    }
                    className="flex-1 min-w-0 px-4 py-3 rounded-xl bg-[#090B11] border border-white/[0.12] focus:border-cyanNeon-400 outline-none text-sm text-white placeholder:text-slate-500 disabled:opacity-55"
                  />
                  <button
                    type="submit"
                    disabled={!canCurrentPlayerGuess || !deepDiveText.trim()}
                    className="px-5 py-3 rounded-xl tactile-play-btn text-sm font-bold text-[#041318] cursor-pointer shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    Lock Answer
                  </button>
                </form>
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

          {room.phase === 'round-reveal' && (room.revealedTrack || room.deepDiveReveals) && (
            <div className="flex flex-col gap-5">
              {room.mode === 'deep-dive' && room.deepDiveReveals ? (
                <div className="flex flex-col gap-4 rounded-xl bg-[#090B11] border border-cyanNeon-400/30 p-4 sm:p-5">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyanNeon-300">
                      Round {room.currentRound + 1} · Depth &amp; Collision Reveal
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-white mt-0.5">
                      {room.deepDivePrompt?.prompt}
                    </h2>
                  </div>

                  <div className="flex flex-col gap-2">
                    {room.deepDiveReveals.map((row) => (
                      <div
                        key={row.playerId}
                        className={`px-3.5 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                          row.playerId === myPlayerId
                            ? 'bg-cyanNeon-500/12 border-cyanNeon-400/45'
                            : 'bg-white/[0.02] border-white/[0.07]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-white">{row.playerName}</span>
                          <span className="text-slate-500">&rarr;</span>
                          <span className={row.answerText ? 'font-semibold text-cyanNeon-200' : 'text-slate-500'}>
                            {row.answerText ?? 'No answer'}
                          </span>
                          {row.collided && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-[10px] font-mono font-bold text-amber-300">
                              COLLISION -50%
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-right shrink-0">
                          {row.answerText && (
                            <span className="text-slate-400 mr-2.5">{row.depthMeters}m</span>
                          )}
                          <strong className={row.pointsAwarded > 0 ? 'text-emerald-300' : 'text-slate-500'}>
                            +{row.pointsAwarded} pts
                          </strong>
                        </div>
                      </div>
                    ))}
                  </div>

                  {room.deepDiveTopGems && room.deepDiveTopGems.length > 0 && (
                    <div className="pt-2 border-t border-white/[0.07]">
                      <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-slate-400 mb-2">
                        {room.deepDiveVariant === 'crowd-pleaser'
                          ? 'Top Popular Answers'
                          : 'Deepest Gems on Chart'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {room.deepDiveTopGems.map((gem) => (
                          <span
                            key={gem.text}
                            className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 text-[11px] text-slate-200 font-mono"
                          >
                            {gem.text} ({gem.depthMeters}m)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : room.revealedTrack ? (
                <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl bg-[#090B11] border border-cyanNeon-400/30 p-4">
                {room.revealedTrack.artworkUrl && (
                  <img
                    src={room.revealedTrack.artworkUrl}
                    alt={`${room.revealedTrack.title} cover art`}
                    className="w-20 h-20 rounded-xl object-cover shrink-0 border border-white/10"
                  />
                )}
                <div className="flex-1 min-w-0 text-center sm:text-left">
                  <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                    <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-cyanNeon-300">
                      Round {room.currentRound + 1} Answer
                    </span>
                    {room.revealedTrack.releaseYear && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/40 font-mono text-xs font-bold text-amber-300">
                        {room.revealedTrack.releaseYear}
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-xl font-bold text-white truncate mt-0.5">
                    {room.revealedTrack.title}
                  </h2>
                  <p className="text-sm text-slate-300 truncate">{room.revealedTrack.artistName}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {audioBuffer && (
                    <button
                      type="button"
                      onClick={togglePlayback}
                      className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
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
                      className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-cyanNeon-300 inline-flex items-center gap-1.5"
                    >
                      <span>Apple Music</span>
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
              ) : null}

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-400">
                  Next round starts automatically when timer finishes.
                </span>
                {isHost && (
                  <button
                    type="button"
                    onClick={onNextRound}
                    className="py-2.5 px-5 rounded-xl tactile-play-btn text-xs sm:text-sm font-bold text-[#061018] inline-flex items-center gap-1.5 cursor-pointer"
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
                <Trophy size={22} className="text-amber-300" aria-hidden="true" />
                <h1 className="font-display text-2xl font-bold text-white">Final Standings</h1>
              </div>

              {room.teamMode && (
                <div className="grid grid-cols-2 gap-3">
                  <div
                    className={`rounded-xl border p-3.5 flex items-center justify-between ${
                      teamTotals.cyan >= teamTotals.amber
                        ? 'bg-cyanNeon-500/15 border-cyanNeon-400/55'
                        : 'bg-[#090B11] border-white/[0.08]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-mono font-bold uppercase text-cyanNeon-300">
                        Team Cyan
                      </div>
                      {teamTotals.cyan > teamTotals.amber && (
                        <div className="text-[10px] font-mono text-emerald-300 mt-0.5">
                          WINNERS
                        </div>
                      )}
                    </div>
                    <div className="font-mono text-lg font-extrabold text-white">
                      {teamTotals.cyan} pts
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border p-3.5 flex items-center justify-between ${
                      teamTotals.amber >= teamTotals.cyan
                        ? 'bg-amber-400/15 border-amber-400/55'
                        : 'bg-[#090B11] border-white/[0.08]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-mono font-bold uppercase text-amber-300">
                        Team Amber
                      </div>
                      {teamTotals.amber > teamTotals.cyan && (
                        <div className="text-[10px] font-mono text-emerald-300 mt-0.5">
                          WINNERS
                        </div>
                      )}
                    </div>
                    <div className="font-mono text-lg font-extrabold text-white">
                      {teamTotals.amber} pts
                    </div>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
                <table className="w-full text-left text-xs sm:text-sm">
                  <caption className="visually-hidden">Final multiplayer room standings</caption>
                  <thead className="bg-[#090B11] text-slate-400 font-mono text-[11px] uppercase">
                    <tr>
                      <th scope="col" className="px-4 py-2.5">Rank</th>
                      <th scope="col" className="px-4 py-2.5">Player</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {sortedPlayers.map((player, idx) => (
                      <tr
                        key={player.id}
                        className={player.id === myPlayerId ? 'bg-cyanNeon-500/10' : ''}
                      >
                        <td className="px-4 py-3 font-mono font-bold text-cyanNeon-300">
                          #{idx + 1}
                        </td>
                        <td className="px-4 py-3 font-semibold text-white">
                          {player.name}
                          {player.id === myPlayerId && (
                            <span className="ml-2 text-[10px] font-mono text-cyanNeon-300">
                              (You)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-white">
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
                  className="py-2.5 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  Back to Lobby
                </button>
                {isHost && (
                  <button
                    type="button"
                    onClick={onPlayAgain}
                    className="py-2.5 px-5 rounded-xl tactile-play-btn text-xs sm:text-sm font-bold text-[#061018] inline-flex items-center gap-1.5 cursor-pointer"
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
          className="rounded-2xl bg-[#0E121C]/90 border border-white/[0.08] p-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-mono font-bold uppercase tracking-[0.14em] text-slate-300 flex items-center gap-1.5">
              <Users size={14} className="text-cyanNeon-400" aria-hidden="true" />
              <span>Players ({room.players.length})</span>
            </h2>
            <Award size={14} className="text-cyanNeon-400" aria-hidden="true" />
          </div>

          {room.teamMode && (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-cyanNeon-500/10 border border-cyanNeon-400/35 px-2.5 py-2 flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold uppercase text-cyanNeon-300">
                  Cyan
                </span>
                <span className="font-mono text-xs font-extrabold text-white">
                  {teamTotals.cyan}
                </span>
              </div>
              <div className="rounded-lg bg-amber-400/10 border border-amber-400/35 px-2.5 py-2 flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold uppercase text-amber-300">
                  Amber
                </span>
                <span className="font-mono text-xs font-extrabold text-white">
                  {teamTotals.amber}
                </span>
              </div>
            </div>
          )}

          <ul className="flex flex-col gap-2">
            {sortedPlayers.map((player) => (
              <li
                key={player.id}
                className={`rounded-xl border px-3 py-2.5 flex flex-col gap-1.5 ${
                  player.id === myPlayerId
                    ? 'bg-cyanNeon-500/[0.09] border-cyanNeon-400/35'
                    : 'bg-[#090B11] border-white/[0.07]'
                } ${!player.connected ? 'opacity-55' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {room.teamMode && (
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          player.team === 'amber' ? 'bg-amber-400' : 'bg-cyanNeon-400'
                        }`}
                        title={player.team === 'amber' ? 'Team Amber' : 'Team Cyan'}
                      />
                    )}
                    {player.isHost && (
                      <Crown
                        size={13}
                        className="text-amber-300 shrink-0"
                        aria-label="Host"
                      />
                    )}
                    <span className="text-xs font-semibold text-white truncate">
                      {player.name}
                    </span>
                    {player.id === myPlayerId && (
                      <span className="text-[10px] font-mono text-cyanNeon-300">(you)</span>
                    )}
                  </div>
                  <span className="font-mono text-xs font-bold text-white shrink-0">
                    {player.score}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  {renderPlayerStatusBadge(player)}
                  <div className="flex items-center gap-2">
                    {player.roundPointsDelta !== 0 && (
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          player.roundPointsDelta > 0 ? 'text-emerald-300' : 'text-rose-300'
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
                            className="px-2 py-0.5 rounded-md bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/50 text-[10px] font-semibold text-rose-200 cursor-pointer"
                          >
                            Kick
                          </button>
                          <button
                            type="button"
                            aria-label={`Cancel kicking ${player.name}`}
                            onClick={() => setConfirmKickId(null)}
                            className="px-1.5 py-0.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-slate-300 cursor-pointer"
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
                          className="p-1 rounded-md text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition cursor-pointer"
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
