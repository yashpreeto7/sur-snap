import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Crown,
  Film,
  Flame,
  Globe,
  Headphones,
  Lock,
  Mic2,
  PlusCircle,
  Radio,
  RefreshCw,
  Scale,
  SlidersHorizontal,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { BUILTIN_PACK_COUNTS, CATEGORIES } from '../../data/categories';
import type { CustomPlaylist, SnippetOrigin } from '../../types/game';
import {
  BUZZ_TIME_PRESETS,
  STEP_TIMER_PRESETS,
  type PublicRoomSummary,
  type RoomInvitePreview,
  type RoomMode,
  type RoomSettingsInput,
  type RoomTrackInput,
} from '../../types/multiplayer';
import { collectRoomCustomTracks, formatPackSelectionName } from '../../utils/packSelection';
import { PackMultiPicker } from './PackMultiPicker';

interface MultiplayerLobbyProps {
  customPlaylists: CustomPlaylist[];
  selectedPackIds: string[];
  onChangePackIds: (nextPackIds: string[]) => void;
  initialCode?: string;
  initialNickname?: string;
  busy: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  onCreateRoom: (
    nickname: string,
    settings: RoomSettingsInput,
    customTracks?: RoomTrackInput[],
  ) => void;
  onJoinRoom: (code: string, nickname: string) => void;
  onOpenImport?: () => void;
  onManagePlaylist?: (playlistId: string) => void;
  onBackHome: () => void;
}

const MODE_OPTIONS: Array<{
  id: RoomMode;
  group: 'music' | 'arcade';
  label: string;
  summary: string;
  icon: typeof Radio;
}> = [
  {
    id: 'classic-sync',
    group: 'music',
    label: 'Classic Sync',
    summary: 'Shared 0.1s -> 30s steps (60s safety limit, Vote Skip anytime). Faster solves score more.',
    icon: Radio,
  },
  {
    id: 'speed-race',
    group: 'music',
    label: 'Speed Race',
    summary: 'Same hidden track, 60s clock, play & skip snippets at your own pace.',
    icon: Zap,
  },
  {
    id: 'buzz-in',
    group: 'music',
    label: 'Buzz-In',
    summary: 'Hit Buzz first to lock the mic and answer! Wrong buzz costs -250 pts.',
    icon: Sparkles,
  },
  {
    id: 'artist-blitz',
    group: 'music',
    label: 'Artist Blitz',
    summary: 'Synced 3s->7s snippet with 4 artist choices! Fastest right tap scores up to 325 pts.',
    icon: Mic2,
  },
  {
    id: 'song-timeline',
    group: 'music',
    label: 'Song Timeline',
    summary: 'Place mystery songs in chronological release order against a shared anchor track.',
    icon: CalendarClock,
  },
  {
    id: 'scale-duel',
    group: 'arcade',
    label: 'Scale Duel Live',
    summary: 'Compare 249 nations by Population, Area & Borders live. Fastest right pick wins up to 250 pts.',
    icon: Scale,
  },
  {
    id: 'emoji-movies',
    group: 'arcade',
    label: 'Cinema Emoji Live',
    summary: 'Decode Bollywood & Global movie emojis! Solve before the hint unlocks for up to 375 pts.',
    icon: Film,
  },
];

const ROUND_OPTIONS = [5, 10, 15] as const;

const SCALE_DECK_OPTIONS: ReadonlyArray<{ id: 'all' | 'population' | 'area' | 'borders'; label: string }> = [
  { id: 'all', label: 'All Stats (249)' },
  { id: 'population', label: 'Population' },
  { id: 'area', label: 'Land Area' },
  { id: 'borders', label: 'Borders' },
];

const EMOJI_DECK_OPTIONS: ReadonlyArray<{ id: 'all' | 'bollywood' | 'global'; label: string }> = [
  { id: 'all', label: 'All Films (136)' },
  { id: 'bollywood', label: 'Bollywood' },
  { id: 'global', label: 'Global Cinema' },
];

export function MultiplayerLobby({
  customPlaylists,
  selectedPackIds,
  onChangePackIds,
  initialCode = '',
  initialNickname = '',
  busy,
  errorMessage,
  onClearError,
  onCreateRoom,
  onJoinRoom,
  onOpenImport,
  onManagePlaylist,
  onBackHome,
}: MultiplayerLobbyProps) {
  const nicknameId = useId();
  const nicknameHelpId = useId();
  const nicknameErrId = useId();
  const roomCodeId = useId();
  const roomCodeErrId = useId();
  const createHeadingId = useId();
  const joinHeadingId = useId();

  const nicknameInputRef = useRef<HTMLInputElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<'create' | 'join'>('create');
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);

  const [nickname, setNickname] = useState(initialNickname);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState(initialCode.toUpperCase());
  const [joinCodeError, setJoinCodeError] = useState<string | null>(null);
  const [mode, setMode] = useState<RoomMode>('classic-sync');
  const [scaleDeck, setScaleDeck] = useState<'all' | 'population' | 'area' | 'borders'>('all');
  const [emojiEraDeck, setEmojiEraDeck] = useState<'all' | 'bollywood' | 'global'>('all');
  const [roundCount, setRoundCount] = useState<number>(10);
  const [stepTimerSec, setStepTimerSec] = useState<number>(60);
  const [buzzTimeSec, setBuzzTimeSec] = useState<number>(40);
  const [isPublic, setIsPublic] = useState<boolean>(false);
  const [teamMode, setTeamMode] = useState<boolean>(false);
  const [snippetOrigin, setSnippetOrigin] = useState<SnippetOrigin>('intro');
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingPublic, setLoadingPublic] = useState<boolean>(false);

  const cleanInitialCode = initialCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const [browseAll, setBrowseAll] = useState(false);
  const [inviteLookup, setInviteLookup] = useState<{
    code: string;
    status: 'ready' | 'missing';
    preview?: RoomInvitePreview;
  } | null>(null);

  const isInviteLanding = cleanInitialCode.length >= 4 && !browseAll;
  const inviteResult =
    isInviteLanding && inviteLookup?.code === cleanInitialCode ? inviteLookup : null;

  useEffect(() => {
    if (!isInviteLanding) return;
    const controller = new AbortController();
    fetch(`/api/rooms/${encodeURIComponent(cleanInitialCode)}/preview`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          setInviteLookup({ code: cleanInitialCode, status: 'missing' });
          return;
        }
        const data = (await res.json()) as { preview?: RoomInvitePreview };
        setInviteLookup(
          data.preview
            ? { code: cleanInitialCode, status: 'ready', preview: data.preview }
            : { code: cleanInitialCode, status: 'missing' },
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setInviteLookup({ code: cleanInitialCode, status: 'missing' });
        }
      });
    return () => controller.abort();
  }, [cleanInitialCode, isInviteLanding]);

  const fetchPublicRooms = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/rooms/public', { signal });
      if (!res.ok) return;
      const data = (await res.json()) as { rooms?: PublicRoomSummary[] };
      if (!signal?.aborted) {
        setPublicRooms(Array.isArray(data.rooms) ? data.rooms : []);
      }
    } catch {
      // Ignore abort / transient fetch errors
    } finally {
      if (!signal?.aborted) {
        setLoadingPublic(false);
      }
    }
  }, []);

  useEffect(() => {
    if (isInviteLanding) return;
    const controller = new AbortController();
    fetch('/api/rooms/public', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { rooms?: PublicRoomSummary[] };
        if (!controller.signal.aborted) {
          setPublicRooms(Array.isArray(data.rooms) ? data.rooms : []);
        }
      })
      .catch(() => {
        // Ignore abort / transient fetch errors
      });
    return () => controller.abort();
  }, [isInviteLanding]);

  const validateNickname = (value: string): boolean => {
    const clean = value.trim();
    if (!clean) {
      setNicknameError('Enter a nickname (1–20 characters) first.');
      return false;
    }
    setNicknameError(null);
    return true;
  };

  const handleJoinPublicRoom = (code: string) => {
    if (busy) return;
    if (!validateNickname(nickname)) {
      nicknameInputRef.current?.focus();
      return;
    }
    onJoinRoom(code, nickname.trim());
  };

  const exitInviteLanding = () => {
    setBrowseAll(true);
    onClearError();
    if (window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    if (!validateNickname(nickname)) {
      nicknameInputRef.current?.focus();
      return;
    }

    if (mode === 'scale-duel') {
      const deckLabel =
        SCALE_DECK_OPTIONS.find((d) => d.id === scaleDeck)?.label ?? 'All Stats (249)';
      onCreateRoom(nickname.trim(), {
        mode,
        packId: scaleDeck,
        packIds: [scaleDeck],
        packName: deckLabel,
        roundCount,
        stepTimerSec,
        buzzTimeSec,
        isPublic,
        teamMode,
        snippetOrigin,
      });
      return;
    }

    if (mode === 'emoji-movies') {
      const deckLabel =
        EMOJI_DECK_OPTIONS.find((d) => d.id === emojiEraDeck)?.label ?? 'All Films (136)';
      onCreateRoom(nickname.trim(), {
        mode,
        packId: emojiEraDeck,
        packIds: [emojiEraDeck],
        packName: deckLabel,
        roundCount,
        stepTimerSec,
        buzzTimeSec,
        isPublic,
        teamMode,
        snippetOrigin,
      });
      return;
    }

    const packName = formatPackSelectionName(selectedPackIds, CATEGORIES, customPlaylists);
    const customTracks = collectRoomCustomTracks(selectedPackIds, customPlaylists);
    const primaryPackId = selectedPackIds.length === 1 ? selectedPackIds[0] : 'mix';

    onCreateRoom(
      nickname.trim(),
      {
        mode,
        packId: primaryPackId,
        packIds: selectedPackIds,
        packName,
        roundCount,
        stepTimerSec,
        buzzTimeSec,
        isPublic,
        teamMode,
        snippetOrigin,
      },
      customTracks,
    );
  };

  const handleJoinSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    if (!validateNickname(nickname)) {
      nicknameInputRef.current?.focus();
      return;
    }

    const cleanedCode = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanedCode.length < 4) {
      setJoinCodeError('Enter the 4-character room code (e.g. MEHF).');
      codeInputRef.current?.focus();
      return;
    }
    setJoinCodeError(null);
    onJoinRoom(cleanedCode, nickname.trim());
  };

  if (isInviteLanding) {
    const modeLabel =
      MODE_OPTIONS.find((m) => m.id === inviteResult?.preview?.mode)?.label ?? 'Live Match';
    const preview = inviteResult?.preview;

    return (
      <div className="w-full max-w-lg mx-auto py-4">
        <form
          onSubmit={handleJoinSubmit}
          noValidate
          className="rounded-sm bg-mahogany border border-brass-taupe p-6 sm:p-7 flex flex-col gap-5 shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBackHome}
              className="px-2.5 py-1 rounded-sm bg-espresso hover:bg-umber border border-bronze text-[11px] font-mono uppercase text-sand hover:text-cream inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft size={13} aria-hidden="true" />
              <span>Home</span>
            </button>
            <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-ochre inline-flex items-center gap-1.5">
              <Crown size={13} aria-hidden="true" />
              <span>Room Invite</span>
            </span>
            <span className="font-mono text-sm font-bold tracking-[0.2em] px-2.5 py-1 rounded-sm bg-espresso border border-bronze text-cream">
              #{cleanInitialCode}
            </span>
          </div>

          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-normal text-cream">
              {preview ? `Join ${preview.hostName}'s Live Room` : `Join Room ${cleanInitialCode}`}
            </h1>
            <p className="text-xs sm:text-sm text-sand mt-1">
              Pick a display nickname to jump straight into the waiting room.
            </p>
          </div>

          {preview && (
            <div className="rounded-sm bg-espresso border border-brass-taupe p-3.5 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-clay font-mono text-[10px] uppercase tracking-wider">Mode</div>
                <div className="font-semibold text-cream mt-0.5">
                  {modeLabel}
                  {preview.teamMode ? ' · 2 Teams' : ''}
                </div>
              </div>
              <div>
                <div className="text-clay font-mono text-[10px] uppercase tracking-wider">Pack</div>
                <div className="font-semibold text-cream mt-0.5 truncate">{preview.packName}</div>
              </div>
              <div>
                <div className="text-clay font-mono text-[10px] uppercase tracking-wider">Rounds &amp; Speed</div>
                <div className="font-semibold font-mono text-ochre mt-0.5">
                  {preview.roundCount} ·{' '}
                  {preview.stepTimerSec === 0 ? 'Vote ∞' : `${preview.stepTimerSec}s`}
                </div>
              </div>
              <div>
                <div className="text-clay font-mono text-[10px] uppercase tracking-wider">Players Inside</div>
                <div className="font-semibold font-mono text-terracotta-warm mt-0.5">
                  {preview.playerCount} connected
                </div>
              </div>
            </div>
          )}

          {inviteResult?.status === 'missing' && (
            <div
              role="alert"
              className="rounded-sm bg-ochre/10 border border-ochre/45 px-4 py-3 text-xs text-ochre"
            >
              This invite room has ended or expired. Ask the host for a new link or create your own room.
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-sm bg-rust/15 border border-rust/50 px-4 py-3 text-xs text-cream flex items-center justify-between gap-3"
            >
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={onClearError}
                className="text-xs font-semibold text-sand hover:text-cream underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor={nicknameId} className="text-xs font-semibold text-sand">
              Your Nickname <span aria-hidden="true" className="text-terracotta">*</span>
            </label>
            <input
              ref={nicknameInputRef}
              id={nicknameId}
              name="nickname"
              type="text"
              required
              autoFocus
              maxLength={20}
              autoComplete="nickname"
              autoCorrect="off"
              autoCapitalize="words"
              enterKeyHint="go"
              value={nickname}
              aria-invalid={nicknameError ? 'true' : undefined}
              aria-describedby={nicknameError ? `${nicknameHelpId} ${nicknameErrId}` : nicknameHelpId}
              onChange={(e) => {
                setNickname(e.target.value);
                if (nicknameError) setNicknameError(null);
                if (errorMessage) onClearError();
              }}
              onBlur={() => {
                if (nickname.length > 0) validateNickname(nickname);
              }}
              placeholder="e.g. Aman"
              className="w-full px-3.5 py-2.5 min-h-[46px] rounded-sm bg-espresso border border-bronze focus:border-terracotta focus:outline-none text-sm text-cream placeholder:text-clay transition"
            />
            <span id={nicknameHelpId} className="text-[11px] text-clay">
              Up to 20 characters shown in the waiting room and scoreboard.
            </span>
            {nicknameError && (
              <p id={nicknameErrId} role="alert" className="text-xs text-rust font-medium mt-0.5">
                {nicknameError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={busy || inviteResult?.status === 'missing'}
            className="w-full py-3 px-5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-espresso text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition analog-btn disabled:opacity-50"
          >
            <Users size={16} aria-hidden="true" />
            <span>
              {busy
                ? 'Joining Room...'
                : preview
                  ? `Join ${preview.hostName}'s Room`
                  : 'Join Waiting Room'}
            </span>
          </button>

          <button
            type="button"
            onClick={exitInviteLanding}
            className="text-xs text-sand hover:text-terracotta-warm underline self-center cursor-pointer"
          >
            Or create your own room / enter another code
          </button>
        </form>
      </div>
    );
  }

  const activeModeObj = MODE_OPTIONS.find((m) => m.id === mode) ?? MODE_OPTIONS[0];
  const ActiveModeIcon = activeModeObj.icon;
  const isArcade = mode === 'scale-duel' || mode === 'emoji-movies';
  const musicModes = MODE_OPTIONS.filter((m) => m.group === 'music');
  const arcadeModes = MODE_OPTIONS.filter((m) => m.group === 'arcade');

  const advancedSummary = [
    stepTimerSec === 0 ? 'Vote ∞' : `${stepTimerSec}s timer`,
    ...(mode === 'buzz-in' ? [`${buzzTimeSec}s buzz`] : []),
    teamMode ? '2 Teams' : 'Free-for-All',
    ...(!isArcade ? [snippetOrigin === 'hook' ? 'Hook ~14s' : 'Intro 0s'] : []),
  ].join(' · ');

  return (
    <div className="w-full max-w-3xl mx-auto py-2 flex flex-col gap-5">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="px-3 py-1.5 rounded-sm bg-mahogany hover:bg-umber border border-bronze text-xs font-mono uppercase tracking-wider text-sand hover:text-cream inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Home</span>
          </button>
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-normal tracking-tight text-cream">
              Live Party Rooms
            </h1>
            <p className="text-xs text-sand">
              Play songs, custom playlists, or arcade trivia live with friends.
            </p>
          </div>
        </div>
      </div>

      {/* Error Alert Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-sm bg-rust/15 border border-rust/50 px-4 py-3 text-xs sm:text-sm text-cream flex items-center justify-between gap-3"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={onClearError}
            className="text-xs font-semibold text-sand hover:text-cream underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Nickname + Mode Tabs Card */}
      <div className="rounded-sm bg-mahogany border border-brass-taupe p-4 sm:p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5 flex-1">
          <label htmlFor={nicknameId} className="text-xs font-semibold text-sand">
            Your Nickname <span aria-hidden="true" className="text-terracotta">*</span>
          </label>
          <input
            ref={nicknameInputRef}
            id={nicknameId}
            name="nickname"
            type="text"
            required
            maxLength={20}
            autoComplete="nickname"
            autoCorrect="off"
            autoCapitalize="words"
            value={nickname}
            aria-invalid={nicknameError ? 'true' : undefined}
            aria-describedby={nicknameError ? nicknameErrId : undefined}
            onChange={(e) => {
              setNickname(e.target.value);
              if (nicknameError) setNicknameError(null);
              if (errorMessage) onClearError();
            }}
            placeholder="Enter display name (e.g. Yash)"
            className="w-full px-3.5 py-2.5 min-h-[44px] rounded-sm bg-espresso border border-bronze focus:border-terracotta focus:outline-none text-sm text-cream placeholder:text-clay transition"
          />
          {nicknameError && (
            <p id={nicknameErrId} role="alert" className="text-xs text-rust font-medium">
              {nicknameError}
            </p>
          )}
        </div>

        {/* Clean 2-Tab Switcher */}
        <div
          role="tablist"
          aria-label="Live rooms action"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-sm bg-espresso border border-brass-taupe shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'create'}
            onClick={() => setActiveTab('create')}
            className={`px-4 py-2 rounded-sm text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === 'create'
                ? 'bg-terracotta text-espresso'
                : 'text-sand hover:text-cream'
            }`}
          >
            <PlusCircle size={14} aria-hidden="true" />
            <span>Create Room</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'join'}
            onClick={() => setActiveTab('join')}
            className={`px-4 py-2 rounded-sm text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === 'join'
                ? 'bg-terracotta text-espresso'
                : 'text-sand hover:text-cream'
            }`}
          >
            <Users size={14} aria-hidden="true" />
            <span>
              Join Room{publicRooms.length > 0 ? ` (${publicRooms.length})` : ''}
            </span>
          </button>
        </div>
      </div>

      {/* TAB 1: CREATE ROOM (Focused 3-Step Builder + Collapsible Advanced) */}
      {activeTab === 'create' ? (
        <form
          onSubmit={handleCreateSubmit}
          aria-labelledby={createHeadingId}
          noValidate
          className="rounded-sm bg-mahogany border border-brass-taupe p-5 sm:p-6 flex flex-col gap-5 shadow-[0_20px_44px_rgba(0,0,0,0.35)]"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-brass-taupe">
            <h2 id={createHeadingId} className="font-display text-lg font-normal text-cream">
              1. Pick a Game Mode
            </h2>
            <span className="text-[10px] font-mono uppercase tracking-wider text-ochre bg-espresso border border-ochre/35 px-2 py-0.5 rounded-sm">
              Zero Login
            </span>
          </div>

          {/* Grouped Mode Pills */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                Music Modes
              </span>
              <div className="flex flex-wrap gap-2">
                {musicModes.map((opt) => {
                  const Icon = opt.icon;
                  const active = mode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMode(opt.id)}
                      className={`px-3 py-2 rounded-sm border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                        active
                          ? 'bg-umber border-terracotta text-cream'
                          : 'bg-espresso border-brass-taupe text-sand hover:border-bronze hover:text-cream'
                      }`}
                    >
                      <Icon
                        size={14}
                        className={active ? 'text-terracotta-warm' : 'text-clay'}
                        aria-hidden="true"
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                Arcade Modes (No Audio Needed)
              </span>
              <div className="flex flex-wrap gap-2">
                {arcadeModes.map((opt) => {
                  const Icon = opt.icon;
                  const active = mode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMode(opt.id)}
                      className={`px-3 py-2 rounded-sm border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                        active
                          ? 'bg-umber border-ochre text-cream'
                          : 'bg-espresso border-brass-taupe text-sand hover:border-bronze hover:text-cream'
                      }`}
                    >
                      <Icon
                        size={14}
                        className={active ? 'text-ochre' : 'text-clay'}
                        aria-hidden="true"
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-sm bg-espresso/80 border border-brass-taupe px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-sand">
              <ActiveModeIcon size={15} className="text-terracotta-warm shrink-0" aria-hidden="true" />
              <span>{activeModeObj.summary}</span>
            </div>
          </div>

          {/* Step 2: Pack / Custom Playlist or Arcade Deck */}
          <div className="flex flex-col gap-2">
            <h3 className="font-display text-lg font-normal text-cream">
              {isArcade ? '2. Pick Your Deck' : '2. Choose Songs or Custom Playlist'}
            </h3>

            {mode === 'scale-duel' ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {SCALE_DECK_OPTIONS.map((opt) => {
                  const checked = scaleDeck === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setScaleDeck(opt.id)}
                      className={`min-h-[42px] px-3 rounded-sm border text-xs font-semibold cursor-pointer transition ${
                        checked
                          ? 'bg-umber border-terracotta text-cream'
                          : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : mode === 'emoji-movies' ? (
              <div className="grid grid-cols-3 gap-2">
                {EMOJI_DECK_OPTIONS.map((opt) => {
                  const checked = emojiEraDeck === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEmojiEraDeck(opt.id)}
                      className={`min-h-[42px] px-3 rounded-sm border text-xs font-semibold cursor-pointer transition ${
                        checked
                          ? 'bg-umber border-terracotta text-cream'
                          : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <PackMultiPicker
                categories={CATEGORIES}
                packCounts={BUILTIN_PACK_COUNTS}
                customPlaylists={customPlaylists}
                selectedPackIds={selectedPackIds}
                onChange={(nextIds) => onChangePackIds(nextIds)}
                onOpenImport={onOpenImport}
                onManagePlaylist={onManagePlaylist}
              />
            )}
          </div>

          {/* Step 3: Essential Options + Advanced Toggle */}
          <div className="flex flex-col gap-3">
            <h3 className="font-display text-lg font-normal text-cream">3. Match Basics</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <fieldset className="flex flex-col gap-1.5">
                <legend className="text-[10px] font-mono uppercase tracking-[0.14em] text-clay mb-1">
                  Rounds
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  {ROUND_OPTIONS.map((count) => {
                    const checked = roundCount === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setRoundCount(count)}
                        className={`min-h-[40px] rounded-sm border text-xs font-mono font-bold cursor-pointer transition ${
                          checked
                            ? 'bg-umber border-terracotta text-cream'
                            : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                        }`}
                      >
                        {count}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset className="flex flex-col gap-1.5">
                <legend className="text-[10px] font-mono uppercase tracking-[0.14em] text-clay mb-1">
                  Privacy
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { val: false, label: 'Private Invite', icon: Lock },
                    { val: true, label: 'Public Lobby', icon: Globe },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const checked = isPublic === opt.val;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setIsPublic(opt.val)}
                        className={`min-h-[40px] px-2.5 rounded-sm border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                          checked
                            ? 'bg-umber border-terracotta text-cream'
                            : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                        }`}
                      >
                        <Icon size={13} aria-hidden="true" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </div>

            {/* Collapsible Advanced Match Rules */}
            <div className="rounded-sm bg-espresso/60 border border-brass-taupe">
              <button
                type="button"
                aria-expanded={showAdvanced}
                onClick={() => setShowAdvanced((prev) => !prev)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-sand hover:text-cream cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 font-semibold">
                  <SlidersHorizontal size={13} className="text-ochre" aria-hidden="true" />
                  <span>Advanced Match Rules</span>
                  <span className="font-mono text-[11px] font-normal text-clay">
                    ({advancedSummary})
                  </span>
                </span>
                {showAdvanced ? (
                  <ChevronUp size={15} aria-hidden="true" />
                ) : (
                  <ChevronDown size={15} aria-hidden="true" />
                )}
              </button>

              {showAdvanced && (
                <div className="px-3.5 pb-3.5 pt-2 border-t border-brass-taupe/60 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                      {mode === 'speed-race' ? 'Round Timer' : 'Auto-Skip Timer'}
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {STEP_TIMER_PRESETS.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setStepTimerSec(sec)}
                          className={`min-h-[36px] rounded-sm border text-[11px] font-mono font-bold cursor-pointer transition ${
                            stepTimerSec === sec
                              ? 'bg-umber border-terracotta text-cream'
                              : 'bg-mahogany border-brass-taupe text-sand hover:text-cream'
                          }`}
                        >
                          {sec === 0 ? 'Vote ∞' : `${sec}s`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {mode === 'buzz-in' && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
                        Buzz Guess Window
                      </span>
                      <div className="grid grid-cols-5 gap-1.5">
                        {BUZZ_TIME_PRESETS.map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => setBuzzTimeSec(sec)}
                            className={`min-h-[36px] rounded-sm border text-[11px] font-mono font-bold cursor-pointer transition ${
                              buzzTimeSec === sec
                                ? 'bg-umber border-ochre text-ochre'
                                : 'bg-mahogany border-brass-taupe text-sand hover:text-cream'
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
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
                          onClick={() => setTeamMode(opt.val)}
                          className={`min-h-[36px] rounded-sm border text-xs font-semibold cursor-pointer transition ${
                            teamMode === opt.val
                              ? 'bg-umber border-terracotta text-cream'
                              : 'bg-mahogany border-brass-taupe text-sand hover:text-cream'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {!isArcade && (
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
                            onClick={() => setSnippetOrigin(opt.val)}
                            className={`min-h-[36px] rounded-sm border text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition ${
                              snippetOrigin === opt.val
                                ? 'bg-umber border-ochre text-ochre'
                                : 'bg-mahogany border-brass-taupe text-sand hover:text-cream'
                            }`}
                          >
                            {opt.val === 'hook' && <Flame size={12} aria-hidden="true" />}
                            <span>{opt.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3.5 px-5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-espresso text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition analog-btn disabled:opacity-60"
          >
            <Headphones size={17} aria-hidden="true" />
            <span>{busy ? 'Creating Room...' : 'Create Live Room'}</span>
          </button>
        </form>
      ) : (
        /* TAB 2: JOIN BY CODE + OPEN PUBLIC ROOMS */
        <div className="flex flex-col gap-4">
          <form
            onSubmit={handleJoinSubmit}
            aria-labelledby={joinHeadingId}
            noValidate
            className="rounded-sm bg-mahogany border border-brass-taupe p-5 sm:p-6 flex flex-col gap-4 shadow-[0_20px_44px_rgba(0,0,0,0.35)]"
          >
            <div>
              <h2 id={joinHeadingId} className="font-display text-lg font-normal text-cream flex items-center gap-2">
                <Users size={17} className="text-terracotta" aria-hidden="true" />
                <span>Join with Room Code</span>
              </h2>
              <p className="text-xs text-sand mt-1">
                Enter the 4-letter code shared by the room host.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 flex flex-col gap-1">
                <input
                  ref={codeInputRef}
                  id={roomCodeId}
                  name="roomCode"
                  type="text"
                  required
                  maxLength={6}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  enterKeyHint="go"
                  value={joinCode}
                  aria-label="Room Code"
                  aria-invalid={joinCodeError ? 'true' : undefined}
                  aria-describedby={joinCodeError ? roomCodeErrId : undefined}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase());
                    if (joinCodeError) setJoinCodeError(null);
                    if (errorMessage) onClearError();
                  }}
                  placeholder="MEHF"
                  className="w-full px-4 py-3 min-h-[48px] rounded-sm bg-espresso border border-bronze focus:border-terracotta focus:outline-none font-mono text-lg font-bold tracking-[0.25em] uppercase text-cream placeholder:text-clay transition"
                />
                {joinCodeError && (
                  <p id={roomCodeErrId} role="alert" className="text-xs text-rust font-medium">
                    {joinCodeError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={busy}
                className="sm:w-44 py-3 px-5 min-h-[48px] rounded-sm bg-terracotta hover:bg-terracotta-warm text-sm font-bold text-espresso transition analog-btn flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>{busy ? 'Joining...' : 'Join Room'}</span>
              </button>
            </div>
          </form>

          <section
            aria-label="Open Public Rooms"
            className="rounded-sm bg-mahogany border border-brass-taupe p-5 sm:p-6 flex flex-col gap-3 shadow-[0_20px_44px_rgba(0,0,0,0.35)]"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-brass-taupe">
              <h2 className="font-display text-base font-normal text-cream flex items-center gap-2">
                <Globe size={16} className="text-sage" aria-hidden="true" />
                <span>Open Public Rooms</span>
              </h2>
              <button
                type="button"
                disabled={loadingPublic}
                onClick={() => {
                  setLoadingPublic(true);
                  void fetchPublicRooms();
                }}
                aria-label="Refresh public rooms"
                className="px-2.5 py-1 rounded-sm bg-espresso hover:bg-umber border border-bronze text-[11px] font-semibold text-sand hover:text-cream inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  size={12}
                  className={loadingPublic ? 'animate-spin' : ''}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>

            {publicRooms.length === 0 ? (
              <p className="text-xs text-clay py-2">
                No public lobbies open right now. Switch to Create Room and choose Public Lobby to start one.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {publicRooms.map((r) => {
                  const modeLabel =
                    MODE_OPTIONS.find((m) => m.id === r.mode)?.label ?? 'Live Match';
                  return (
                    <li
                      key={r.code}
                      className="rounded-sm bg-espresso border border-brass-taupe p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-ochre">
                            #{r.code}
                          </span>
                          <span className="text-xs font-semibold text-cream truncate">
                            {r.hostName}&apos;s Room
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-sm bg-mahogany border border-brass-taupe text-sand">
                            {r.playerCount}/{r.maxPlayers}
                          </span>
                          {r.teamMode && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-sm bg-umber border border-bronze text-ochre">
                              2 Teams
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-clay truncate mt-0.5">
                          {modeLabel} · {r.packName} · {r.roundCount} rounds
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleJoinPublicRoom(r.code)}
                        className="px-3.5 py-1.5 min-h-[36px] rounded-sm bg-terracotta hover:bg-terracotta-warm text-espresso text-xs font-bold shrink-0 transition analog-btn cursor-pointer disabled:opacity-50"
                      >
                        Join
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
