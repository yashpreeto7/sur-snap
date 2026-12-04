import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { AudioPlayerCard } from './components/AudioPlayerCard';
import { GuessInput } from './components/GuessInput';
import { HelpDialog } from './components/HelpDialog';
import { ImportPlaylistDialog } from './components/ImportPlaylistDialog';
import { ManagePackDialog } from './components/ManagePackDialog';
import { StudioFooter } from './components/StudioFooter';
import { StudioHeaderNav, type NavGroupId } from './components/StudioHeaderNav';
import { MultiplayerLobby } from './components/multiplayer/MultiplayerLobby';
import { MultiplayerRoomView } from './components/multiplayer/MultiplayerRoomView';

const HomeHubView = lazy(() =>
  import('./components/HomeHubView').then((m) => ({ default: m.HomeHubView })),
);
const TimelineGameView = lazy(() =>
  import('./components/TimelineGameView').then((m) => ({ default: m.TimelineGameView })),
);
const ArtistBlitzView = lazy(() =>
  import('./components/ArtistBlitzView').then((m) => ({ default: m.ArtistBlitzView })),
);
const ScaleDuelView = lazy(() =>
  import('./components/arcade/ScaleDuelView').then((m) => ({ default: m.ScaleDuelView })),
);
const EmojiMoviesView = lazy(() =>
  import('./components/arcade/EmojiMoviesView').then((m) => ({ default: m.EmojiMoviesView })),
);
const SaveOneView = lazy(() =>
  import('./components/arcade/SaveOneView').then((m) => ({ default: m.SaveOneView })),
);
import { BUILTIN_PACK_COUNTS, CATEGORIES } from './data/categories';
import {
  getCachedCatalogTracks,
  loadAllCatalogTracks,
  loadBuiltinPacksForIds,
  loadExtraAutocompleteSongs,
  scheduleIdleCatalogPreload,
} from './data/catalogClient';
import { AudioEngine } from './services/audioEngine';
import { soundCues } from './services/soundCues';
import {
  cleanTrackTitle,
  resolveTrackPreview,
  type ResolvedTrackPreview,
} from './services/itunes';
import {
  loadSavedMultiplayerSession,
  MultiplayerClient,
  saveMultiplayerSession,
  type GuessFeedbackEvent,
} from './services/multiplayerClient';
import {
  ATTEMPT_DURATIONS,
  MAX_PREVIEW_SECONDS,
  getSnippetPlaybackWindow,
  type AppMode,
  type CatalogTrack,
  type CategoryId,
  type CustomPlaylist,
  type GuessEntry,
  type PlaylistSource,
  type RoundPhase,
  type SearchSuggestion,
  type SessionStats,
} from './types/game';
import type {
  PublicRoomState,
  RoomSettingsInput,
  RoomTrackInput,
} from './types/multiplayer';
import { dedupeTracksByTitleAndArtist, evaluateGuess } from './utils/matching';
import {
  collectRoomCustomTracks,
  formatPackSelectionName,
  isBuiltinPackId,
  normalizePackIds,
  serializePackSelectionKey,
  togglePackInSelection,
} from './utils/packSelection';

function shuffleIds(tracks: CatalogTrack[]): number[] {
  const ids = tracks.map((t) => t.id);
  for (let i = ids.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

function getActiveCustomTracks(custom: CustomPlaylist): CatalogTrack[] {
  const disabled = new Set(custom.disabledIds ?? []);
  const active = custom.tracks.filter((t) => !disabled.has(t.id));
  return active.length > 0 ? active : custom.tracks;
}

function getPool(
  packIdsOrId: string | string[],
  customPlaylists: CustomPlaylist[],
  catalogTracks: CatalogTrack[],
): CatalogTrack[] {
  const packIds = normalizePackIds(packIdsOrId);
  if (packIds.includes('all-india')) return catalogTracks;

  const selectedBuiltins = new Set(packIds.filter((id) => isBuiltinPackId(id)));
  const selectedCustoms = packIds.filter(
    (id) => !isBuiltinPackId(id) && id !== 'all-india',
  );

  let combined: CatalogTrack[] = [];
  for (const cid of selectedCustoms) {
    const custom = customPlaylists.find((p) => p.id === cid);
    if (!custom) continue;
    combined = dedupeTracksByTitleAndArtist(combined, getActiveCustomTracks(custom)).combined;
  }

  if (selectedBuiltins.size > 0) {
    const builtinPool = catalogTracks.filter((t) => selectedBuiltins.has(t.category));
    combined =
      combined.length === 0
        ? builtinPool
        : dedupeTracksByTitleAndArtist(combined, builtinPool).combined;
  }

  return combined;
}

const SOURCE_SHORT_TAG: Record<PlaylistSource, string> = {
  'apple-music': 'AM',
  youtube: 'YT',
  spotify: 'SP',
};

const SOURCE_LABEL: Record<PlaylistSource, string> = {
  'apple-music': 'Apple Music import',
  youtube: 'YouTube import',
  spotify: 'Spotify import',
};

const STEP_POINTS = [1000, 800, 650, 500, 350, 250] as const;

function readRoomParamFromUrl(): string {
  try {
    const raw = new URLSearchParams(window.location.search).get('room') ?? '';
    return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  } catch {
    return '';
  }
}

export function App() {
  const initialRoomParam = useMemo(() => readRoomParamFromUrl(), []);
  const savedMpSession = useMemo(() => loadSavedMultiplayerSession(), []);

  const [appMode, setAppMode] = useState<AppMode>(() =>
    initialRoomParam || savedMpSession ? 'multiplayer' : 'home',
  );
  const [mpBusy, setMpBusy] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpRoom, setMpRoom] = useState<PublicRoomState | null>(null);
  const [mpPlayerId, setMpPlayerId] = useState<string | null>(null);
  const [mpClockOffsetMs, setMpClockOffsetMs] = useState(0);
  const [mpFeedback, setMpFeedback] = useState<GuessFeedbackEvent | null>(null);

  const [customPlaylists, setCustomPlaylists] = useState<CustomPlaylist[]>(() => {
    try {
      const saved = localStorage.getItem('sursnap_custom_playlists_v1');
      if (saved) return JSON.parse(saved) as CustomPlaylist[];
    } catch {
      // Ignore storage failures
    }
    return [];
  });

  const [selectedPackIds, setSelectedPackIds] = useState<string[]>(['all-india']);
  const activePackIdsRef = useRef<string[]>(['all-india']);
  const [mixMode, setMixMode] = useState<boolean>(false);
  const [loadedCatalog, setLoadedCatalog] = useState<CatalogTrack[]>(() =>
    getCachedCatalogTracks(),
  );
  const [extraSongs, setExtraSongs] = useState<SearchSuggestion[]>([]);
  const [roundNumber, setRoundNumber] = useState(1);
  const queuesRef = useRef<Record<string, number[]>>({});
  const [currentTrack, setCurrentTrack] = useState<CatalogTrack | null>(null);

  const [resolvedPreview, setResolvedPreview] =
    useState<ResolvedTrackPreview | null>(null);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);

  const [phase, setPhase] = useState<RoundPhase>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [guesses, setGuesses] = useState<GuessEntry[]>([]);
  const [selectedStep, setSelectedStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importTargetId, setImportTargetId] = useState<string | null>(null);
  const [managePackId, setManagePackId] = useState<string | null>(null);
  const [manageSessionKey, setManageSessionKey] = useState(0);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const autoSkipStreakRef = useRef(0);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sursnap_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const [stats, setStats] = useState<SessionStats>(() => {
    try {
      const saved = localStorage.getItem('sursnap-stats-v2');
      if (saved) return JSON.parse(saved) as SessionStats;
    } catch {
      // Ignore storage failures
    }
    return { played: 0, won: 0, streak: 0, bestStreak: 0, points: 0 };
  });

  const [audioPrefs, setAudioPrefs] = useState<{ volumePercent: number; muted: boolean }>(() => {
    try {
      const saved = localStorage.getItem('sursnap_audio_volume_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as { volumePercent?: number; muted?: boolean };
        if (typeof parsed.volumePercent === 'number' && Number.isFinite(parsed.volumePercent)) {
          return {
            volumePercent: Math.max(0, Math.min(100, Math.round(parsed.volumePercent))),
            muted: Boolean(parsed.muted),
          };
        }
      }
    } catch {
      // Ignore storage failures
    }
    return { volumePercent: 80, muted: false };
  });

  const [playFromCheckpoint, setPlayFromCheckpoint] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sursnap_checkpoint_playback_v1') === 'true';
    } catch {
      return false;
    }
  });

  const [soloHookMode, setSoloHookMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sursnap_hook_mode_v1') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleCheckpoint = useCallback(() => {
    setPlayFromCheckpoint((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sursnap_checkpoint_playback_v1', String(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  }, []);

  const handleToggleSoloHookMode = useCallback(() => {
    setSoloHookMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sursnap_hook_mode_v1', String(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  }, []);

  const effectiveGain = audioPrefs.muted ? 0 : audioPrefs.volumePercent / 100;
  const volumeGainRef = useRef(effectiveGain);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<AudioEngine | null>(null);
  const getEngine = useCallback(() => {
    if (!engineRef.current) {
      engineRef.current = new AudioEngine(volumeGainRef.current);
    }
    return engineRef.current;
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('sursnap-stats-v2', JSON.stringify(stats));
    } catch {
      // Ignore storage failures
    }
  }, [stats]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'sursnap_custom_playlists_v1',
        JSON.stringify(customPlaylists),
      );
    } catch {
      // Ignore storage failures
    }
  }, [customPlaylists]);

  useEffect(() => {
    try {
      localStorage.setItem('sursnap_sidebar_collapsed', String(sidebarCollapsed));
    } catch {
      // Ignore storage failures
    }
  }, [sidebarCollapsed]);

  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const getMpClient = useCallback(() => {
    if (!mpClientRef.current) {
      mpClientRef.current = new MultiplayerClient();
    }
    return mpClientRef.current;
  }, []);

  const [mpEngine] = useState(() => new AudioEngine(effectiveGain));
  const [arcadeEngine] = useState(() => new AudioEngine(effectiveGain));
  const prevMpRoomRef = useRef<PublicRoomState | null>(null);

  useEffect(() => {
    volumeGainRef.current = effectiveGain;
    engineRef.current?.setVolume(effectiveGain);
    mpEngine.setVolume(effectiveGain);
    arcadeEngine.setVolume(effectiveGain);
    soundCues.setVolume(effectiveGain);
    try {
      localStorage.setItem('sursnap_audio_volume_v1', JSON.stringify(audioPrefs));
    } catch {
      // Ignore storage failures
    }
  }, [arcadeEngine, audioPrefs, effectiveGain, mpEngine]);

  const handleChangeVolume = (nextPercent: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextPercent)));
    setAudioPrefs({
      volumePercent: clamped,
      muted: false,
    });
  };

  const handleToggleMute = () => {
    setAudioPrefs((prev) => {
      if (prev.muted || prev.volumePercent === 0) {
        return {
          volumePercent: prev.volumePercent > 0 ? prev.volumePercent : 60,
          muted: false,
        };
      }
      return { ...prev, muted: true };
    });
  };

  useEffect(() => {
    const client = getMpClient();
    client.setHandlers({
      onRoomState: (state, playerId, clockOffsetMs) => {
        const prev = prevMpRoomRef.current;
        if (prev && prev.code === state.code) {
          if (state.phase === 'buzz-window' && prev.phase !== 'buzz-window') {
            soundCues.play('buzz');
          } else if (
            state.phase === 'playing' &&
            prev.phase === 'playing' &&
            state.currentRound === prev.currentRound &&
            state.stepIndex > prev.stepIndex
          ) {
            soundCues.play('step');
          }
        }
        prevMpRoomRef.current = state;
        setMpBusy(false);
        setMpError(null);
        setMpRoom(state);
        setMpPlayerId(playerId);
        setMpClockOffsetMs(clockOffsetMs);
      },
      onGuessFeedback: (fb) => {
        setMpFeedback(fb);
        if (fb.status === 'correct') {
          soundCues.play('solve');
        } else if (fb.status === 'artist-match') {
          soundCues.play('artist');
        } else if (fb.status === 'wrong') {
          soundCues.play('miss');
        }
      },
      onKicked: (reason) => {
        prevMpRoomRef.current = null;
        mpEngine.stop();
        setMpBusy(false);
        setMpRoom(null);
        setMpPlayerId(null);
        setMpFeedback(null);
        setMpError(reason || 'Removed from room by host.');
        if (window.location.search.includes('room=')) {
          window.history.replaceState({}, '', window.location.pathname);
        }
      },
      onError: (code, message) => {
        setMpBusy(false);
        setMpError(message);
        if (code === 'ROOM_NOT_FOUND') {
          saveMultiplayerSession(null);
        }
      },
    });

    if (savedMpSession && (!initialRoomParam || savedMpSession.roomCode === initialRoomParam)) {
      void client
        .joinRoom(savedMpSession.roomCode, savedMpSession.nickname, savedMpSession.reconnectToken)
        .catch(() => {
          // Allow user to retry or join manually on lobby
        });
    }

    return () => {
      engineRef.current?.dispose();
      mpEngine.dispose();
      arcadeEngine.dispose();
      mpClientRef.current?.disconnect();
    };
  }, [arcadeEngine, getMpClient, initialRoomParam, mpEngine, savedMpSession]);

  const categoryCounts = BUILTIN_PACK_COUNTS;

  const searchCatalog = useMemo(() => {
    const customTracks = customPlaylists.flatMap((p) => p.tracks);
    if (customTracks.length === 0) return loadedCatalog;
    const seen = new Set<number>();
    const merged: CatalogTrack[] = [];
    for (const t of [...customTracks, ...loadedCatalog]) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      merged.push(t);
    }
    return merged;
  }, [customPlaylists, loadedCatalog]);

  const drawNextTrack = useCallback(
    (
      targetPackIds: string | string[],
      playlistsList: CustomPlaylist[],
      catalogTracks: CatalogTrack[],
      excludeId?: number,
    ): CatalogTrack | null => {
      const pool = getPool(targetPackIds, playlistsList, catalogTracks);
      if (pool.length === 0) return null;
      const key = serializePackSelectionKey(
        Array.isArray(targetPackIds) ? targetPackIds : [targetPackIds],
      );
      let queue = queuesRef.current[key];
      if (!queue || queue.length === 0) {
        queue = shuffleIds(pool);
        if (queue.length > 1 && queue[0] === excludeId) {
          [queue[0], queue[queue.length - 1]] = [queue[queue.length - 1], queue[0]];
        }
      }

      const [nextId, ...rest] = queue;
      queuesRef.current[key] = rest;
      return pool.find((t) => t.id === nextId) ?? pool[0];
    },
    [],
  );

  // Lazy-load split catalog packs cleanly (eager in Solo mode, idle preload elsewhere)
  useEffect(() => {
    let cancelled = false;
    if (appMode === 'solo') {
      void Promise.all([loadAllCatalogTracks(), loadExtraAutocompleteSongs()]).then(
        ([allTracks, extras]) => {
          if (cancelled) return;
          setLoadedCatalog(allTracks);
          setExtraSongs(extras);
          setCurrentTrack(
            (prev) =>
              prev ??
              drawNextTrack(activePackIdsRef.current, [], allTracks),
          );
        },
      );
      return () => {
        cancelled = true;
      };
    }

    const cancelPreload = scheduleIdleCatalogPreload((allTracks) => {
      if (!cancelled) setLoadedCatalog(allTracks);
    });
    return () => {
      cancelled = true;
      cancelPreload();
    };
  }, [appMode, drawNextTrack]);

  // Load preview audio whenever currentTrack changes
  useEffect(() => {
    if (!currentTrack) return;
    const trackSnapshot = currentTrack;
    const controller = new AbortController();
    engineRef.current?.stop();

    async function fetchAndDecode() {
      try {
        const resolved = await resolveTrackPreview(
          trackSnapshot.id,
          `${trackSnapshot.title} ${trackSnapshot.artistName}`,
          controller.signal,
        );
        if (controller.signal.aborted) return;

        const buffer = await getEngine().loadBuffer(
          resolved.previewUrl,
          controller.signal,
        );
        if (controller.signal.aborted) return;

        setResolvedPreview(resolved);
        setAudioBuffer(buffer);
        autoSkipStreakRef.current = 0;
        setPhase('playing');
      } catch (err) {
        if (controller.signal.aborted) return;
        const pool = getPool(selectedPackIds, customPlaylists, loadedCatalog);
        if (
          trackSnapshot.id < 0 &&
          pool.length > 1 &&
          autoSkipStreakRef.current < 3
        ) {
          autoSkipStreakRef.current += 1;
          setImportNotice(
            `Skipped unavailable preview: "${trackSnapshot.title}"`,
          );
          const nextTrack = drawNextTrack(
            selectedPackIds,
            customPlaylists,
            loadedCatalog,
            trackSnapshot.id,
          );
          if (!nextTrack) return;
          setIsPlaying(false);
          setElapsedSec(0);
          setGuesses([]);
          setSelectedStep(0);
          setResolvedPreview(null);
          setAudioBuffer(null);
          setErrorMessage(null);
          setPhase('loading');
          setCurrentTrack(nextTrack);
          return;
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to reach Apple Music India preview.',
        );
        setPhase('error');
      }
    }

    void fetchAndDecode();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack, getEngine]);

  const startTrack = useCallback((track: CatalogTrack) => {
    engineRef.current?.stop();
    setIsPlaying(false);
    setElapsedSec(0);
    setGuesses([]);
    setSelectedStep(0);
    setResolvedPreview(null);
    setAudioBuffer(null);
    setErrorMessage(null);
    setPhase('loading');
    setCurrentTrack(track);
  }, []);

  const attemptIndex = Math.min(guesses.length, ATTEMPT_DURATIONS.length - 1);

  const playForStep = useCallback(
    (stepIdx: number) => {
      if (!audioBuffer || phase === 'loading' || phase === 'error') return;
      const isRoundOver = phase === 'won' || phase === 'lost';
      const win = isRoundOver
        ? {
            startSec: 0,
            endSec: Math.min(MAX_PREVIEW_SECONDS, audioBuffer.duration),
          }
        : getSnippetPlaybackWindow(
            stepIdx,
            playFromCheckpoint,
            soloHookMode ? 'hook' : 'intro',
            audioBuffer.duration,
          );

      setIsPlaying(true);
      void getEngine().playSnippet(
        audioBuffer,
        win.endSec,
        (elapsed) => setElapsedSec(elapsed),
        () => {
          setIsPlaying(false);
          setElapsedSec(0);
        },
        win.startSec,
      );
    },
    [audioBuffer, getEngine, phase, playFromCheckpoint, soloHookMode],
  );

  const handleTogglePlay = useCallback(() => {
    if (!audioBuffer || phase === 'loading' || phase === 'error') return;

    if (isPlaying) {
      engineRef.current?.stop();
      setIsPlaying(false);
      setElapsedSec(0);
      return;
    }

    playForStep(selectedStep);
  }, [audioBuffer, isPlaying, phase, playForStep, selectedStep]);

  const handleSelectStepTile = useCallback(
    (stepIdx: number) => {
      if (phase === 'loading' || phase === 'error') return;
      if (stepIdx > attemptIndex && phase === 'playing') return;
      engineRef.current?.stop();
      setIsPlaying(false);
      setElapsedSec(0);
      setSelectedStep(stepIdx);
      playForStep(stepIdx);
    },
    [attemptIndex, phase, playForStep],
  );

  const finishRound = useCallback((won: boolean, attemptsUsed: number) => {
    setPhase(won ? 'won' : 'lost');
    setStats((prev) => {
      const nextStreak = won ? prev.streak + 1 : 0;
      const earned = won ? STEP_POINTS[attemptsUsed - 1] ?? 250 : 0;
      return {
        played: prev.played + 1,
        won: prev.won + (won ? 1 : 0),
        streak: nextStreak,
        bestStreak: Math.max(prev.bestStreak, nextStreak),
        points: prev.points + earned,
      };
    });
  }, []);

  const handleSelectGuess = (suggestion: SearchSuggestion) => {
    if (phase !== 'playing' || !currentTrack) return;
    engineRef.current?.stop();
    setIsPlaying(false);
    setElapsedSec(0);

    const status = evaluateGuess(suggestion, {
      id: resolvedPreview?.trackId ?? currentTrack.id,
      title: currentTrack.title,
      trackName: resolvedPreview?.trackName ?? currentTrack.trackName,
      artistName: resolvedPreview?.artistName ?? currentTrack.artistName,
    });

    const entry: GuessEntry = {
      attemptIndex: guesses.length,
      durationSec: ATTEMPT_DURATIONS[attemptIndex],
      status,
      guessedTitle: suggestion.title,
      guessedArtist: suggestion.artistName,
    };

    const nextGuesses = [...guesses, entry];
    setGuesses(nextGuesses);

    if (status === 'correct') {
      soundCues.play('solve');
      setLiveAnnouncement(
        `Correct! ${currentTrack.title} by ${currentTrack.artistName}.`,
      );
      finishRound(true, nextGuesses.length);
      return;
    }

    if (nextGuesses.length >= ATTEMPT_DURATIONS.length) {
      soundCues.play('miss');
      setLiveAnnouncement(
        `Out of guesses. The song was ${currentTrack.title} by ${currentTrack.artistName}.`,
      );
      finishRound(false, nextGuesses.length);
      return;
    }

    soundCues.play(status === 'artist-match' ? 'artist' : 'miss');
    const nextStep = nextGuesses.length;
    setSelectedStep(nextStep);
    const nextSec = ATTEMPT_DURATIONS[nextStep];
    setLiveAnnouncement(
      status === 'artist-match'
        ? `Right artist, wrong song. Unlocked ${nextSec} seconds.`
        : `Wrong guess. Unlocked ${nextSec} seconds.`,
    );
    playForStep(nextStep);
  };

  const handleSkip = useCallback(() => {
    if (phase !== 'playing' || !currentTrack) return;
    engineRef.current?.stop();
    setIsPlaying(false);
    setElapsedSec(0);

    const entry: GuessEntry = {
      attemptIndex: guesses.length,
      durationSec: ATTEMPT_DURATIONS[attemptIndex],
      status: 'skipped',
    };
    const nextGuesses = [...guesses, entry];
    setGuesses(nextGuesses);

    if (nextGuesses.length >= ATTEMPT_DURATIONS.length) {
      soundCues.play('miss');
      setLiveAnnouncement(
        `Out of snippets. The song was ${currentTrack.title} by ${currentTrack.artistName}.`,
      );
      finishRound(false, nextGuesses.length);
    } else {
      soundCues.play('step');
      const nextStep = nextGuesses.length;
      setSelectedStep(nextStep);
      const nextSec = ATTEMPT_DURATIONS[nextStep];
      setLiveAnnouncement(`Skipped. Unlocked ${nextSec} seconds.`);
      playForStep(nextStep);
    }
  }, [attemptIndex, currentTrack, finishRound, guesses, phase, playForStep]);

  const handleGiveUp = useCallback(() => {
    if (phase !== 'playing' || !currentTrack) return;
    engineRef.current?.stop();
    setIsPlaying(false);
    setElapsedSec(0);
    setLiveAnnouncement(
      `Track revealed: ${currentTrack.title} by ${currentTrack.artistName}.`,
    );
    finishRound(false, guesses.length);
  }, [currentTrack, finishRound, guesses.length, phase]);

  const applyPackSelection = async (
    nextPackIds: string[],
    playlistsOverride?: CustomPlaylist[],
    closeSidebar = true,
  ) => {
    const activePlaylists = playlistsOverride ?? customPlaylists;
    const normalized = normalizePackIds(nextPackIds);
    activePackIdsRef.current = normalized;
    if (closeSidebar) {
      setMobileSidebarOpen(false);
    }
    setSelectedPackIds(normalized);
    setRoundNumber(1);

    await loadBuiltinPacksForIds(normalized);
    const latestCatalog = getCachedCatalogTracks();
    if (latestCatalog.length > 0) {
      setLoadedCatalog(latestCatalog);
    }
    const poolCatalog = latestCatalog.length > 0 ? latestCatalog : loadedCatalog;
    const nextTrack = drawNextTrack(normalized, activePlaylists, poolCatalog);
    if (nextTrack) {
      startTrack(nextTrack);
    }
  };

  const handleSidebarPackClick = (packId: string) => {
    if (mixMode) {
      const nextPackIds = togglePackInSelection(selectedPackIds, packId);
      void applyPackSelection(nextPackIds, undefined, false);
      return;
    }
    void applyPackSelection([packId], undefined, true);
  };

  const handleNextSong = () => {
    setRoundNumber((prev) => prev + 1);
    const nextTrack = drawNextTrack(
      selectedPackIds,
      customPlaylists,
      loadedCatalog,
      currentTrack?.id,
    );
    if (nextTrack) {
      startTrack(nextTrack);
    }
  };

  const handleResetCurrentRound = () => {
    engineRef.current?.stop();
    setIsPlaying(false);
    setElapsedSec(0);
    setGuesses([]);
    setSelectedStep(0);
    if (audioBuffer) {
      setPhase('playing');
    }
  };

  const syncHostCustomPackIfActive = (
    packIdsToApply: string[],
    nextPlaylists: CustomPlaylist[],
  ) => {
    if (
      appMode !== 'multiplayer' ||
      !mpRoom ||
      mpRoom.phase !== 'lobby' ||
      !mpRoom.players.some((p) => p.id === mpPlayerId && p.isHost)
    ) {
      return;
    }
    const nextPackName = formatPackSelectionName(packIdsToApply, CATEGORIES, nextPlaylists);
    const customTracks = collectRoomCustomTracks(packIdsToApply, nextPlaylists);
    const primaryPackId = packIdsToApply.length === 1 ? packIdsToApply[0] : 'mix';
    getMpClient().updateSettings(
      {
        mode: mpRoom.mode,
        packId: primaryPackId,
        packIds: packIdsToApply,
        packName: nextPackName,
        roundCount: mpRoom.roundCount,
        stepTimerSec: mpRoom.stepTimerSec,
        buzzTimeSec: mpRoom.buzzTimeSec,
      },
      customTracks,
    );
  };

  const handleImportedPlaylist = (
    playlist: CustomPlaylist,
    mergeIntoId: string | null,
  ) => {
    if (!mergeIntoId) {
      const nextList = [playlist, ...customPlaylists];
      setCustomPlaylists(nextList);
      setImportNotice(
        `Created "${playlist.name}" with ${playlist.tracks.length} tracks.`,
      );
      const roomCustomId = playlist.id.startsWith('custom:') ? playlist.id : `custom:${playlist.id}`;
      setMpCreatePackIds([roomCustomId]);
      syncHostCustomPackIfActive([roomCustomId], nextList);
      void applyPackSelection([playlist.id], nextList);
      return;
    }

    let addedCount = 0;
    let mergedPackName = playlist.name;
    let totalCount = 0;

    const nextList = customPlaylists.map((existing) => {
      if (existing.id !== mergeIntoId) return existing;
      mergedPackName = existing.name;
      const { combined, added } = dedupeTracksByTitleAndArtist(
        existing.tracks,
        playlist.tracks,
      );
      addedCount = added.length;
      totalCount = combined.length;
      return {
        ...existing,
        tracks: combined,
      };
    });

    queuesRef.current = {};
    setCustomPlaylists(nextList);
    setImportNotice(
      addedCount > 0
        ? `Added ${addedCount} new songs into "${mergedPackName}" (${totalCount} total).`
        : `All songs from that link were already inside "${mergedPackName}".`,
    );
    const mergedRoomId = mergeIntoId.startsWith('custom:') ? mergeIntoId : `custom:${mergeIntoId}`;
    setMpCreatePackIds([mergedRoomId]);
    syncHostCustomPackIfActive([mergedRoomId], nextList);
    void applyPackSelection([mergeIntoId], nextList);
  };

  const handleDeleteCustomPlaylist = (
    e: React.MouseEvent,
    playlistId: string,
  ) => {
    e.stopPropagation();
    const nextList = customPlaylists.filter((p) => p.id !== playlistId);
    setCustomPlaylists(nextList);
    queuesRef.current = {};
    if (managePackId === playlistId) {
      setManagePackId(null);
    }
    if (selectedPackIds.includes(playlistId)) {
      const remaining = selectedPackIds.filter((id) => id !== playlistId);
      void applyPackSelection(
        remaining.length > 0 ? remaining : ['all-india'],
        nextList,
      );
    }
  };

  const openManagePack = (playlistId: string) => {
    setMobileSidebarOpen(false);
    setManageSessionKey((prev) => prev + 1);
    setManagePackId(playlistId);
  };

  const handleSaveManagedPack = (updated: CustomPlaylist) => {
    const nextList = customPlaylists.map((p) =>
      p.id === updated.id ? updated : p,
    );
    queuesRef.current = {};
    setCustomPlaylists(nextList);

    if (mpRoom && mpRoom.packIds.some((id) => id === updated.id || id === `custom:${updated.id}`)) {
      syncHostCustomPackIfActive(mpRoom.packIds, nextList);
    }

    const activePool = getActiveCustomTracks(updated);
    const mutedCount = updated.tracks.length - activePool.length;
    setImportNotice(
      mutedCount > 0
        ? `Saved "${updated.name}" (${activePool.length} active, ${mutedCount} muted).`
        : `Saved "${updated.name}" (${activePool.length} active tracks).`,
    );

    if (selectedPackIds.includes(updated.id)) {
      const mergedPool = getPool(selectedPackIds, nextList, loadedCatalog);
      const stillPlayable =
        currentTrack !== null && mergedPool.some((t) => t.id === currentTrack.id);
      if (!stillPlayable) {
        const nextTrack = drawNextTrack(selectedPackIds, nextList, loadedCatalog);
        if (nextTrack) {
          startTrack(nextTrack);
        }
      }
    }
  };

  const manageTargetPack = useMemo(
    () => customPlaylists.find((p) => p.id === managePackId) ?? null,
    [customPlaylists, managePackId],
  );

  // Global Keyboard Shortcuts: Space (Play), S (Skip), / (Search), [ (Sidebar Collapse), Esc (Drawer)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (appMode !== 'solo') return;
      if (helpOpen || importOpen || manageTargetPack !== null) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === '[' && !isTyping && window.innerWidth >= 1024) {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      } else if (
        e.code === 'Space' &&
        !isTyping &&
        target?.tagName !== 'BUTTON'
      ) {
        e.preventDefault();
        handleTogglePlay();
      } else if ((e.key === 's' || e.key === 'S') && !isTyping) {
        e.preventDefault();
        handleSkip();
      } else if (e.key === 'Escape') {
        setMobileSidebarOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appMode, handleSkip, handleTogglePlay, helpOpen, importOpen, manageTargetPack]);

  const [mpCreatePackIds, setMpCreatePackIds] = useState<string[]>(['all-india']);

  const isMusicMode = (m: AppMode) => m === 'solo' || m === 'timeline' || m === 'artist-snap';
  const isArcadeMode = (m: AppMode) =>
    m === 'save-one' || m === 'scale-duel' || m === 'emoji-movies';

  const switchAppMode = (nextMode: AppMode, presetPackIds?: string[]) => {
    setMobileSidebarOpen(false);
    if (nextMode !== appMode) {
      engineRef.current?.stop();
      setIsPlaying(false);
      mpEngine.stop();
      arcadeEngine.stop();
      setAppMode(nextMode);
    }
    if (nextMode === 'solo' && presetPackIds && presetPackIds.length > 0) {
      void applyPackSelection(presetPackIds);
    }
  };

  const handleNavigateGroup = (group: NavGroupId) => {
    if (group === 'home') {
      switchAppMode('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (group === 'live') {
      switchAppMode('multiplayer');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (group === 'music') {
      if (!isMusicMode(appMode)) {
        switchAppMode('solo');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!isArcadeMode(appMode)) {
      switchAppMode('save-one');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const arcadeScores = useMemo(() => {
    if (appMode !== 'home') {
      return {
        timelineBest: 0,
        artistBest: 0,
        scaleBest: 0,
        emojiBest: 0,
      };
    }
    const readScore = (key: string): number => {
      try {
        const val = Number(localStorage.getItem(key) ?? '0');
        return Number.isFinite(val) ? val : 0;
      } catch {
        return 0;
      }
    };
    return {
      timelineBest: readScore('sursnap_timeline_best_v1'),
      artistBest: readScore('sursnap_artist_best_v1'),
      scaleBest: readScore('sursnap_scale_best_v1'),
      emojiBest: readScore('sursnap_emoji_best_v1'),
    };
  }, [appMode]);

  const handleMpCreateRoom = async (
    nickname: string,
    settings: RoomSettingsInput,
    customTracks?: RoomTrackInput[],
  ) => {
    setMpBusy(true);
    setMpError(null);
    setMpFeedback(null);
    try {
      await getMpClient().createRoom(nickname, settings, customTracks);
    } catch (err) {
      setMpBusy(false);
      setMpError(err instanceof Error ? err.message : 'Failed to create room.');
    }
  };

  const handleMpJoinRoom = async (code: string, nickname: string) => {
    setMpBusy(true);
    setMpError(null);
    setMpFeedback(null);
    try {
      await getMpClient().joinRoom(code, nickname);
    } catch (err) {
      setMpBusy(false);
      setMpError(err instanceof Error ? err.message : 'Failed to join room.');
    }
  };

  const handleMpLeaveRoom = () => {
    prevMpRoomRef.current = null;
    mpEngine.stop();
    getMpClient().leaveRoom();
    setMpRoom(null);
    setMpFeedback(null);
    setMpError(null);
    if (window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const isMultiPack = selectedPackIds.length > 1;
  const activeCustom = !isMultiPack
    ? customPlaylists.find((p) => p.id === selectedPackIds[0])
    : undefined;
  const activeBuiltIn = !isMultiPack
    ? CATEGORIES.find((c) => c.id === selectedPackIds[0])
    : undefined;
  const activePackName = isMultiPack
    ? formatPackSelectionName(selectedPackIds, CATEGORIES, customPlaylists)
    : activeCustom?.name ?? activeBuiltIn?.name ?? 'All India Mix';

  const activeCount = useMemo(() => {
    if (selectedPackIds.includes('all-india')) {
      return categoryCounts['all-india'];
    }
    if (isMultiPack) {
      const livePool = getPool(selectedPackIds, customPlaylists, loadedCatalog);
      if (livePool.length > 0) return livePool.length;
    }
    if (activeCustom) return getActiveCustomTracks(activeCustom).length;
    if (activeBuiltIn) return categoryCounts[activeBuiltIn.id];
    return selectedPackIds.reduce((sum, id) => {
      const c = customPlaylists.find((p) => p.id === id);
      if (c) return sum + getActiveCustomTracks(c).length;
      return sum + (categoryCounts[id as CategoryId] ?? 0);
    }, 0);
  }, [activeBuiltIn, activeCustom, categoryCounts, customPlaylists, isMultiPack, loadedCatalog, selectedPackIds]);

  const activePackDesc = isMultiPack
    ? `Mixed ${selectedPackIds.length} packs: ${formatPackSelectionName(selectedPackIds, CATEGORIES, customPlaylists, selectedPackIds.length)}`
    : activeCustom
      ? `${SOURCE_LABEL[activeCustom.source]} · ${activeCount}${
          activeCount < activeCustom.tracks.length
            ? `/${activeCustom.tracks.length}`
            : ''
        } playable songs`
      : activeBuiltIn?.tagline ?? '';

  const displayTitle = resolvedPreview
    ? cleanTrackTitle(resolvedPreview.trackName)
    : currentTrack?.title ?? '';
  const displayArtist = resolvedPreview?.artistName ?? currentTrack?.artistName ?? '';
  const displayAlbum = resolvedPreview?.albumName ?? currentTrack?.albumName ?? '';
  const displayArt = resolvedPreview?.artworkUrl || currentTrack?.artworkUrl || '';
  const earnedPoints =
    phase === 'won' ? STEP_POINTS[guesses.length - 1] ?? 250 : 0;

  return (
    <div className="min-h-screen flex flex-col bg-espresso text-cream relative">
      {/* Persistent Top Studio Header & Navigation */}
      <StudioHeaderNav
        appMode={appMode}
        streak={stats.streak}
        points={stats.points}
        activePackName={activePackName}
        volumePercent={audioPrefs.volumePercent}
        muted={audioPrefs.muted}
        onChangeVolume={handleChangeVolume}
        onToggleMute={handleToggleMute}
        onNavigateGroup={handleNavigateGroup}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenMobileRail={appMode === 'solo' ? () => setMobileSidebarOpen(true) : undefined}
      />

      {/* Mobile Sidebar Backdrop (Solo Mode) */}
      {appMode === 'solo' && mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 bg-black/75 z-30 lg:hidden"
          aria-hidden="true"
        />
      )}

      {/* Body Split: Optional Left Pack Rail (Solo Mode) + Centered Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row relative">
        {appMode === 'solo' && (
          <aside
            className={`desktop-sidebar custom-scroll fixed lg:static top-0 lg:top-auto left-0 z-40 h-[100dvh] lg:h-auto lg:min-h-full w-[264px] shrink-0 bg-mahogany border-r border-brass-taupe flex flex-col justify-between p-4 transition-transform duration-300 ease-out lg:translate-x-0 ${
              mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
            } ${sidebarCollapsed ? 'is-collapsed' : ''}`}
          >
            <div className="flex flex-col gap-4 overflow-y-auto overflow-x-hidden pr-0.5 custom-scroll">
              {/* Rail Identity + Collapse Toggle */}
              <div className="sidebar-header-row flex items-center justify-between gap-2 pb-3 border-b border-brass-taupe">
                <button
                  type="button"
                  onClick={handleResetCurrentRound}
                  title="Mehfil: Reset Current Round"
                  className="flex items-center gap-2.5 group shrink-0 text-left cursor-pointer"
                >
                  <div className="w-8 h-8 bg-espresso border border-terracotta flex items-center justify-center font-mono text-[11px] font-bold text-terracotta">
                    0.1s
                  </div>
                  <div className="sidebar-collapsible-text">
                    <h1 className="font-display font-bold text-base text-cream leading-none">
                      Music Packs
                    </h1>
                    <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-ochre mt-1">
                      Solo Console
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  title={sidebarCollapsed ? 'Expand Sidebar ([)' : 'Collapse Sidebar ([)'}
                  aria-label="Toggle Sidebar Width"
                  onClick={() => setSidebarCollapsed((prev) => !prev)}
                  className="hidden lg:flex w-8 h-8 bg-espresso border border-brass-taupe hover:border-ochre items-center justify-center text-sand hover:text-cream transition shrink-0 cursor-pointer"
                >
                  <svg
                    className={`w-4 h-4 transition-transform duration-200 ${
                      sidebarCollapsed ? 'rotate-180' : ''
                    }`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="3" width="18" height="18" rx="1" />
                    <line x1="9" y1="3" x2="9" y2="21" />
                    <polyline points="15 9 12 12 15 15" />
                  </svg>
                </button>

                <button
                  type="button"
                  aria-label="Close categories"
                  onClick={() => setMobileSidebarOpen(false)}
                  className="lg:hidden p-1.5 text-sand hover:text-cream cursor-pointer"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              {/* Import Playlist Button */}
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  setImportTargetId(null);
                  setImportOpen(true);
                }}
                title="Import Playlist Link (Apple Music, YouTube, Spotify)"
                className="analog-btn sidebar-cat-btn w-full px-3 py-2 bg-espresso hover:bg-umber border border-bronze hover:border-terracotta text-cream font-mono text-[11px] uppercase tracking-wider flex items-center gap-2.5 cursor-pointer"
              >
                <span className="w-7 h-7 shrink-0 bg-terracotta text-cream flex items-center justify-center">
                  <Plus size={15} aria-hidden="true" />
                </span>
                <span className="sidebar-collapsible-text truncate">
                  Import Playlist
                </span>
              </button>

              {/* Imported Custom Playlists */}
              {customPlaylists.length > 0 && (
                <div>
                  <div className="sidebar-collapsible-text flex items-center justify-between px-1 mb-2">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-clay">
                      Imported
                    </span>
                    <span className="text-[10px] font-mono text-sand">
                      {customPlaylists.length} PACK{customPlaylists.length > 1 ? 'S' : ''}
                    </span>
                  </div>

                  <nav className="flex flex-col gap-1" aria-label="Imported Playlists">
                    {customPlaylists.map((pl) => {
                      const isActive = selectedPackIds.includes(pl.id);
                      return (
                        <div
                          key={pl.id}
                          className={`group relative border transition flex items-center ${
                            isActive
                              ? 'bg-umber border-terracotta text-cream'
                              : 'border-transparent hover:bg-umber/60 text-sand hover:text-cream'
                          }`}
                        >
                          <button
                            type="button"
                            aria-pressed={isActive}
                            title={`${pl.name} (${pl.tracks.length} tracks)`}
                            onClick={() => handleSidebarPackClick(pl.id)}
                            className="sidebar-cat-btn flex-1 min-w-0 text-left px-2.5 py-2 flex items-center gap-2.5 cursor-pointer"
                          >
                            <div
                              className={`w-7 h-7 shrink-0 flex items-center justify-center font-mono text-[10px] font-bold border ${
                                isActive
                                  ? 'bg-terracotta text-cream border-terracotta'
                                  : 'bg-espresso text-sand border-brass-taupe'
                              }`}
                            >
                              {mixMode && isActive ? (
                                <Check size={13} aria-hidden="true" />
                              ) : (
                                SOURCE_SHORT_TAG[pl.source]
                              )}
                            </div>
                            <div className="sidebar-collapsible-text truncate">
                              <div className="text-xs font-semibold truncate text-cream">
                                {pl.name}
                              </div>
                              <div className="text-[11px] text-clay truncate">
                                {(() => {
                                  const activeLen = getActiveCustomTracks(pl).length;
                                  return activeLen < pl.tracks.length
                                    ? `${activeLen}/${pl.tracks.length} active`
                                    : `${pl.tracks.length} tracks`;
                                })()}
                              </div>
                            </div>
                          </button>

                          <div className="sidebar-collapsible-text flex items-center gap-0.5 mr-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                            <button
                              type="button"
                              aria-label={`Manage songs in ${pl.name}`}
                              title="View, select, or remove songs"
                              onClick={(e) => {
                                e.stopPropagation();
                                openManagePack(pl.id);
                              }}
                              className="p-1 text-sand hover:text-ochre cursor-pointer"
                            >
                              <SlidersHorizontal size={12} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Add songs to ${pl.name}`}
                              title="Merge another playlist"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMobileSidebarOpen(false);
                                setImportTargetId(pl.id);
                                setImportOpen(true);
                              }}
                              className="p-1 text-sand hover:text-ochre cursor-pointer"
                            >
                              <Plus size={12} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${pl.name}`}
                              title="Remove playlist"
                              onClick={(e) => handleDeleteCustomPlaylist(e, pl.id)}
                              className="p-1 text-clay hover:text-rust cursor-pointer"
                            >
                              <Trash2 size={12} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </nav>
                </div>
              )}

              {/* Built-In Categories Section */}
              <div>
                <div className="sidebar-collapsible-text flex items-center justify-between px-1 mb-2 gap-1">
                  <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-clay">
                    Categories
                  </span>
                  <button
                    type="button"
                    aria-pressed={mixMode}
                    onClick={() => setMixMode((prev) => !prev)}
                    title="Toggle multi-pack mixing (combine 2+ packs)"
                    className={`px-2 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wider border transition cursor-pointer ${
                      mixMode || isMultiPack
                        ? 'bg-ochre text-espresso border-ochre'
                        : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                    }`}
                  >
                    {mixMode ? 'Mixing' : '+ Mix'}
                  </button>
                </div>

                <nav className="flex flex-col gap-1" aria-label="Music Categories">
                  {CATEGORIES.map((cat) => {
                    const isActive = selectedPackIds.includes(cat.id);
                    const count = categoryCounts[cat.id];
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={isActive}
                        title={`${cat.name} (${count} tracks)`}
                        onClick={() => handleSidebarPackClick(cat.id)}
                        className={`sidebar-cat-btn w-full text-left px-2.5 py-2 border transition flex items-center justify-between gap-2 cursor-pointer ${
                          isActive
                            ? 'bg-umber border-terracotta text-cream'
                            : 'border-transparent hover:bg-umber/60 text-sand hover:text-cream'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 shrink-0 flex items-center justify-center font-mono text-[10px] font-bold border ${
                              isActive
                                ? 'bg-terracotta text-cream border-terracotta'
                                : 'bg-espresso text-sand border-brass-taupe'
                            }`}
                          >
                            {mixMode && cat.id !== 'all-india' ? (
                              isActive ? (
                                <Check size={13} aria-hidden="true" />
                              ) : (
                                <span
                                  className="w-3 h-3 border border-clay"
                                  aria-hidden="true"
                                />
                              )
                            ) : (
                              cat.shortTag
                            )}
                          </div>
                          <div className="sidebar-collapsible-text truncate">
                            <div className="text-xs font-semibold truncate text-cream">
                              {cat.name}
                            </div>
                            <div className="text-[11px] text-clay truncate">
                              {cat.subtitle} ({count})
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </nav>
              </div>
            </div>

            {/* Bottom Sidebar Status Card & Shortcuts */}
            <div className="sidebar-footer-card pt-3 border-t border-brass-taupe flex flex-col gap-2">
              <div className="bg-espresso border border-brass-taupe p-3">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-cream truncate">
                    {activePackName}
                  </span>
                  <span className="text-[11px] font-mono text-ochre shrink-0 tabular-nums">
                    {activeCount} tracks
                  </span>
                </div>
                <p className="text-[11px] text-sand leading-relaxed">
                  {activePackDesc}
                </p>
                {isMultiPack && (
                  <button
                    type="button"
                    onClick={() => {
                      setMixMode(false);
                      void applyPackSelection(['all-india']);
                    }}
                    className="mt-2 w-full py-1.5 px-2.5 bg-umber hover:bg-brass-taupe border border-bronze text-[11px] font-mono uppercase text-cream cursor-pointer"
                  >
                    Clear Mix (All India)
                  </button>
                )}
                {activeCustom && (
                  <button
                    type="button"
                    onClick={() => openManagePack(activeCustom.id)}
                    className="mt-2 w-full py-1.5 px-2.5 bg-mahogany hover:bg-umber border border-ochre text-[11px] font-mono uppercase text-ochre inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal size={12} aria-hidden="true" />
                    <span>Manage Tracks</span>
                  </button>
                )}
              </div>

              <div className="px-1 flex items-center justify-between text-[11px] text-clay font-mono">
                <div className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 text-[10px] bg-espresso border border-brass-taupe text-cream">
                    Space
                  </kbd>
                  <span>Play</span>
                </div>
                <div className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 text-[10px] bg-espresso border border-brass-taupe text-cream">
                    S
                  </kbd>
                  <span>Skip</span>
                </div>
                <div className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 text-[10px] bg-espresso border border-brass-taupe text-cream">
                    [
                  </kbd>
                  <span>Rail</span>
                </div>
              </div>
            </div>
          </aside>
        )}

        {/* RIGHT MAIN WORKSPACE STAGE */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {(isMusicMode(appMode) || isArcadeMode(appMode)) && (
            <div
              role="navigation"
              aria-label={isMusicMode(appMode) ? 'Music Studio games' : 'Arcade games'}
              className="mb-5 flex flex-wrap items-center justify-between gap-2 border border-brass-taupe bg-mahogany px-3 py-2"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ochre px-1">
                {isMusicMode(appMode) ? 'Music Workspace' : 'Arcade Workspace'}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(isMusicMode(appMode)
                  ? ([
                      { id: 'solo', label: '0.1s Song Snap' },
                      { id: 'timeline', label: 'Song Timeline' },
                      { id: 'artist-snap', label: 'Artist Blitz' },
                    ] as const)
                  : ([
                      { id: 'save-one', label: 'Save One' },
                      { id: 'scale-duel', label: 'Scale Duel' },
                      { id: 'emoji-movies', label: 'Cinema Emoji Quiz' },
                    ] as const)
                ).map((tab) => {
                  const active = appMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => switchAppMode(tab.id)}
                      className={`px-3 py-1.5 rounded-sm border text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'bg-terracotta border-terracotta text-espresso font-bold'
                          : 'bg-espresso border-brass-taupe text-sand hover:border-bronze hover:text-cream'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {appMode === 'home' ? (
            <Suspense
              fallback={
                <div className="py-16 text-center font-mono text-xs text-sand">
                  Loading Mehfil Studio...
                </div>
              }
            >
              <HomeHubView
                stats={stats}
                customPackCount={customPlaylists.length}
                timelineBestScore={arcadeScores.timelineBest}
                artistBestScore={arcadeScores.artistBest}
                scaleBestStreak={arcadeScores.scaleBest}
                emojiBestScore={arcadeScores.emojiBest}
                onLaunchMode={(mode, preset) => switchAppMode(mode, preset)}
              />
            </Suspense>
          ) : appMode === 'timeline' ? (
            <Suspense
              fallback={
                <div className="py-16 text-center font-mono text-xs text-sand">
                  Loading Song Timeline...
                </div>
              }
            >
              <TimelineGameView
                audioEngine={arcadeEngine}
                onBackHome={() => switchAppMode('home')}
              />
            </Suspense>
          ) : appMode === 'artist-snap' ? (
            <Suspense
              fallback={
                <div className="py-16 text-center font-mono text-xs text-sand">
                  Loading Artist Blitz...
                </div>
              }
            >
              <ArtistBlitzView
                audioEngine={arcadeEngine}
                onBackHome={() => switchAppMode('home')}
              />
            </Suspense>
          ) : appMode === 'scale-duel' ? (
            <Suspense
              fallback={
                <div className="py-16 text-center font-mono text-xs text-sand">
                  Loading Scale Duel...
                </div>
              }
            >
              <ScaleDuelView onBackHome={() => switchAppMode('home')} />
            </Suspense>
          ) : appMode === 'emoji-movies' ? (
            <Suspense
              fallback={
                <div className="py-16 text-center font-mono text-xs text-sand">
                  Loading Cinema Emoji Quiz...
                </div>
              }
            >
              <EmojiMoviesView onBackHome={() => switchAppMode('home')} />
            </Suspense>
          ) : appMode === 'save-one' ? (
            <Suspense
              fallback={
                <div className="py-16 text-center font-mono text-xs text-sand">
                  Loading Save One Studio...
                </div>
              }
            >
              <SaveOneView
                audioEngine={arcadeEngine}
                onBackHome={() => switchAppMode('home')}
              />
            </Suspense>
          ) : appMode === 'multiplayer' ? (
            mpRoom ? (
              <MultiplayerRoomView
                room={mpRoom}
                myPlayerId={mpPlayerId}
                clockOffsetMs={mpClockOffsetMs}
                customPlaylists={customPlaylists}
                feedback={mpFeedback}
                errorMessage={mpError}
                audioEngine={mpEngine}
                playFromCheckpoint={playFromCheckpoint}
                onToggleCheckpoint={handleToggleCheckpoint}
                onUpdateSettings={(settings, customTracks) =>
                  getMpClient().updateSettings(settings, customTracks)
                }
                onStartMatch={() => getMpClient().startMatch()}
                onRoundReady={(roundIdx) => getMpClient().markRoundReady(roundIdx)}
                onSubmitGuess={(roundIdx, suggestion) =>
                  getMpClient().submitGuess(roundIdx, {
                    id: suggestion.id,
                    title: suggestion.title,
                    trackName: suggestion.trackName,
                    artistName: suggestion.artistName,
                  })
                }
                onSubmitArtistChoice={(roundIdx, choiceIndex) =>
                  getMpClient().submitArtistChoice(roundIdx, choiceIndex)
                }
                onSubmitTimelineSlot={(roundIdx, slotIndex) =>
                  getMpClient().submitTimelineSlot(roundIdx, slotIndex)
                }
                onSubmitScaleChoice={(roundIdx, side) =>
                  getMpClient().submitScaleChoice(roundIdx, side)
                }
                onSubmitEmojiGuess={(roundIdx, guess) =>
                  getMpClient().submitEmojiGuess(roundIdx, guess)
                }
                onSwitchTeam={(team) => getMpClient().switchTeam(team)}
                onSkipStep={(roundIdx) => getMpClient().skipStep(roundIdx)}
                onHostForceSkip={(roundIdx) => getMpClient().hostForceSkip(roundIdx)}
                onKickPlayer={(targetPlayerId) => getMpClient().kickPlayer(targetPlayerId)}
                onBuzzIn={(roundIdx) => getMpClient().buzzIn(roundIdx)}
                onNextRound={() => getMpClient().nextRound()}
                onPlayAgain={() => getMpClient().playAgain()}
                onLeaveRoom={handleMpLeaveRoom}
                onOpenImport={() => {
                  setImportTargetId(null);
                  setImportOpen(true);
                }}
                onManagePlaylist={openManagePack}
              />
            ) : (
              <MultiplayerLobby
                customPlaylists={customPlaylists}
                selectedPackIds={mpCreatePackIds}
                onChangePackIds={setMpCreatePackIds}
                initialCode={initialRoomParam}
                initialNickname={savedMpSession?.nickname ?? ''}
                busy={mpBusy}
                errorMessage={mpError}
                onClearError={() => setMpError(null)}
                onCreateRoom={handleMpCreateRoom}
                onJoinRoom={handleMpJoinRoom}
                onOpenImport={() => {
                  setImportTargetId(null);
                  setImportOpen(true);
                }}
                onManagePlaylist={openManagePack}
                onBackHome={() => switchAppMode('home')}
              />
            )
          ) : (
            <div className="border border-brass-taupe bg-mahogany p-5 sm:p-8 flex flex-col gap-5">
              {/* Solo Strip Status */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-brass-taupe font-mono text-[11px] uppercase tracking-[0.11em]">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => switchAppMode('home')}
                    className="px-2.5 py-1 rounded-sm bg-espresso hover:bg-umber border border-bronze text-[11px] font-mono uppercase text-sand hover:text-cream inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft size={13} aria-hidden="true" />
                    <span>Home</span>
                  </button>
                  <div className="flex items-center gap-2 text-ochre">
                    <span className="w-2 h-2 bg-terracotta inline-block" />
                    <span>
                      {activePackName.toUpperCase()} ({activeCount} TRACKS)
                    </span>
                  </div>
                </div>
                <div className="text-sand tabular-nums">
                  REEL #{String(roundNumber).padStart(3, '0')}
                </div>
              </div>

              {importNotice && (
                <div className="px-3.5 py-2 bg-espresso border border-ochre flex items-center justify-between gap-3 text-xs text-ochre">
                  <span>{importNotice}</span>
                  <button
                    type="button"
                    aria-label="Dismiss notice"
                    onClick={() => setImportNotice(null)}
                    className="text-sand hover:text-cream p-0.5 cursor-pointer"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              )}

              <AudioPlayerCard
                phase={phase}
                attemptIndex={attemptIndex}
                selectedStep={selectedStep}
                guesses={guesses}
                isPlaying={isPlaying}
                elapsedSec={elapsedSec}
                playFromCheckpoint={playFromCheckpoint}
                hookMode={soloHookMode}
                bufferDurationSec={audioBuffer?.duration ?? MAX_PREVIEW_SECONDS}
                errorMessage={errorMessage}
                onSelectStep={handleSelectStepTile}
                onTogglePlay={handleTogglePlay}
                onToggleCheckpoint={handleToggleCheckpoint}
                onToggleHookMode={handleToggleSoloHookMode}
                onSkip={handleSkip}
                onGiveUp={handleGiveUp}
                onRetry={handleNextSong}
              />

              <GuessInput
                catalog={searchCatalog}
                extras={extraSongs}
                activeCategory={selectedPackIds[0] ?? 'all-india'}
                activeCategories={selectedPackIds.filter((id) => isBuiltinPackId(id))}
                disabled={phase !== 'playing'}
                inputRef={searchInputRef}
                onSelectGuess={handleSelectGuess}
              />

              {(phase === 'won' || phase === 'lost') && (
                <section
                  aria-label="Round result"
                  className={`w-full max-w-[920px] mx-auto mt-2 p-5 border transition-all ${
                    phase === 'won'
                      ? 'bg-espresso border-sage'
                      : 'bg-espresso border-rust'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      {displayArt ? (
                        <img
                          src={displayArt}
                          alt={`${displayTitle} album cover`}
                          className="w-14 h-14 object-cover shrink-0 border border-brass-taupe"
                        />
                      ) : (
                        <div
                          className={`w-12 h-12 flex items-center justify-center shrink-0 border ${
                            phase === 'won'
                              ? 'bg-sage/20 border-sage text-sage'
                              : 'bg-rust/20 border-rust text-rust'
                          }`}
                        >
                          {phase === 'won' ? (
                            <Check size={20} aria-hidden="true" />
                          ) : (
                            <X size={20} aria-hidden="true" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider border ${
                              phase === 'won'
                                ? 'bg-sage/20 text-sage border-sage'
                                : 'bg-rust/20 text-rust border-rust'
                            }`}
                          >
                            {phase === 'won'
                              ? `IDENTIFIED IN ${ATTEMPT_DURATIONS[guesses.length - 1] ?? 0.1}S`
                              : guesses.length >= ATTEMPT_DURATIONS.length
                                ? 'OUT OF SNIPPETS'
                                : 'TRACK REVEALED'}
                          </span>
                          {phase === 'won' && (
                            <span className="font-mono text-xs text-ochre font-bold tabular-nums">
                              +{earnedPoints} pts
                            </span>
                          )}
                        </div>
                        <h2 className="font-display font-semibold text-xl sm:text-2xl text-cream mt-1 truncate">
                          {displayTitle}
                        </h2>
                        <p className="text-xs sm:text-sm text-sand truncate">
                          {displayArtist}
                          {displayAlbum ? ` (${displayAlbum})` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 w-full sm:w-auto shrink-0">
                      {resolvedPreview?.appleMusicUrl && (
                        <a
                          href={resolvedPreview.appleMusicUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="analog-btn px-4 py-2.5 bg-mahogany hover:bg-umber border border-bronze text-cream font-mono text-xs uppercase inline-flex items-center justify-center gap-1.5"
                        >
                          <span>Apple Music</span>
                          <ExternalLink size={13} aria-hidden="true" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={handleNextSong}
                        className="analog-btn flex-1 sm:flex-initial px-5 py-2.5 bg-terracotta hover:bg-terracotta-warm border border-terracotta text-cream font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <span>Next Track</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </section>
              )}

              <div className="visually-hidden" aria-live="polite">
                {liveAnnouncement}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* PlayDaily-Style Maintenance Utility Footer */}
      <StudioFooter
        onSwitchMode={(next) => switchAppMode(next)}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenBackup={() => {
          setImportTargetId(null);
          setImportOpen(true);
        }}
      />

      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <ImportPlaylistDialog
        open={importOpen}
        existingPlaylists={customPlaylists}
        initialTargetId={importTargetId}
        onClose={() => {
          setImportOpen(false);
          setImportTargetId(null);
        }}
        onImported={handleImportedPlaylist}
      />
      {manageTargetPack && (
        <ManagePackDialog
          key={`${manageTargetPack.id}-${manageSessionKey}`}
          pack={manageTargetPack}
          onClose={() => setManagePackId(null)}
          onSave={handleSaveManagedPack}
        />
      )}
    </div>
  );
}

export default App;
