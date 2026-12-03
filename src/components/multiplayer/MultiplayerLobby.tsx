import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Anchor,
  CalendarClock,
  Crown,
  Flame,
  Globe,
  Headphones,
  Lock,
  Mic2,
  PlusCircle,
  Radio,
  RefreshCw,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { BUILTIN_PACK_COUNTS, CATEGORIES } from '../../data/categories';
import type { CustomPlaylist, SnippetOrigin } from '../../types/game';
import type { DeepDiveVariant } from '../../utils/arcade/deepDiveEngine';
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
}

const MODE_OPTIONS: Array<{
  id: RoomMode;
  label: string;
  summary: string;
  icon: typeof Radio;
}> = [
  {
    id: 'classic-sync',
    label: 'Classic Sync',
    summary: 'Shared 0.1s -> 30s steps (60s safety limit, Vote Skip anytime). Faster solves score more.',
    icon: Radio,
  },
  {
    id: 'speed-race',
    label: 'Speed Race',
    summary: 'Same hidden track, 60s clock, play & skip at your own pace.',
    icon: Zap,
  },
  {
    id: 'buzz-in',
    label: 'Buzz-In',
    summary: 'Hit Buzz first for 40s to answer! Miss costs -250 pts (can go negative); Vote Skip anytime.',
    icon: Sparkles,
  },
  {
    id: 'artist-blitz',
    label: 'Artist Blitz',
    summary: 'Synced 3s->7s snippet with 4 artist choices! Fastest right tap scores up to 325 pts.',
    icon: Mic2,
  },
  {
    id: 'song-timeline',
    label: 'Song Timeline',
    summary: 'Place mystery songs in chronological release order against your shared Anchor year.',
    icon: CalendarClock,
  },
  {
    id: 'deep-dive',
    label: 'Deep Dive (Krillion)',
    summary: 'Type rare valid answers to score deeper! Matching another player triggers a -50% Crowd Penalty.',
    icon: Anchor,
  },
];

const ROUND_OPTIONS = [5, 10, 15] as const;

export function MultiplayerLobby({
  customPlaylists,
  initialCode = '',
  initialNickname = '',
  busy,
  errorMessage,
  onClearError,
  onCreateRoom,
  onJoinRoom,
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

  const [nickname, setNickname] = useState(initialNickname);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState(initialCode.toUpperCase());
  const [joinCodeError, setJoinCodeError] = useState<string | null>(null);
  const [mode, setMode] = useState<RoomMode>('classic-sync');
  const [packIds, setPackIds] = useState<string[]>(['all-india']);
  const [roundCount, setRoundCount] = useState<number>(10);
  const [stepTimerSec, setStepTimerSec] = useState<number>(60);
  const [buzzTimeSec, setBuzzTimeSec] = useState<number>(40);
  const [isPublic, setIsPublic] = useState<boolean>(false);
  const [teamMode, setTeamMode] = useState<boolean>(false);
  const [snippetOrigin, setSnippetOrigin] = useState<SnippetOrigin>('intro');
  const [deepDiveVariant, setDeepDiveVariant] = useState<DeepDiveVariant>('deep-dive');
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
        if (data.preview) {
          setInviteLookup({
            code: cleanInitialCode,
            status: 'ready',
            preview: data.preview,
          });
        } else {
          setInviteLookup({ code: cleanInitialCode, status: 'missing' });
        }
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

  const validateNickname = (value: string): boolean => {
    const clean = value.trim();
    if (!clean) {
      setNicknameError('Enter a nickname (1–20 characters) first.');
      return false;
    }
    setNicknameError(null);
    return true;
  };

  const handleCreateSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    if (!validateNickname(nickname)) {
      nicknameInputRef.current?.focus();
      return;
    }

    const packName = formatPackSelectionName(packIds, CATEGORIES, customPlaylists);
    const customTracks = collectRoomCustomTracks(packIds, customPlaylists);
    const primaryPackId = packIds.length === 1 ? packIds[0] : 'mix';

    onCreateRoom(
      nickname.trim(),
      {
        mode,
        packId: primaryPackId,
        packIds,
        packName,
        roundCount,
        stepTimerSec,
        buzzTimeSec,
        isPublic,
        teamMode,
        snippetOrigin,
        deepDiveVariant,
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
      setJoinCodeError('Enter the 4-character room code (e.g. SURS).');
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
      <div className="w-full max-w-[540px] mx-auto py-4 flex flex-col gap-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            if (!validateNickname(nickname)) {
              nicknameInputRef.current?.focus();
              return;
            }
            onJoinRoom(cleanInitialCode, nickname.trim());
          }}
          aria-labelledby={joinHeadingId}
          noValidate
          className="rounded-2xl bg-[#0E121C]/95 border border-cyanNeon-400/30 p-6 flex flex-col gap-5 shadow-[0_24px_60px_-16px_rgba(6,182,212,0.22)]"
        >
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.14em] text-cyanNeon-300 mb-1.5">
              <Crown size={14} className="text-amber-300" aria-hidden="true" />
              <span>
                {preview
                  ? `Invited by ${preview.hostName}`
                  : inviteResult?.status === 'missing'
                    ? 'Invite Unavailable'
                    : 'Loading Room Invite...'}
              </span>
            </div>
            <h1 id={joinHeadingId} className="font-display text-2xl font-bold text-white">
              {preview ? `Join ${preview.hostName}'s Room` : 'Join Live Room'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Enter your nickname to step straight into the waiting room.
            </p>
          </div>

          {preview && (
            <div className="rounded-xl bg-[#090B11] border border-white/[0.08] p-3.5 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Mode</div>
                <div className="font-semibold text-white mt-0.5">{modeLabel}</div>
              </div>
              <div>
                <div className="text-slate-500">Pack</div>
                <div className="font-semibold text-white truncate mt-0.5">{preview.packName}</div>
              </div>
              <div>
                <div className="text-slate-500">Rounds & Timer</div>
                <div className="font-semibold text-white mt-0.5">
                  {preview.roundCount} rounds ·{' '}
                  {preview.stepTimerSec === 0 ? 'Vote ∞' : `${preview.stepTimerSec}s`}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Players Inside</div>
                <div className="font-semibold text-cyanNeon-300 mt-0.5">
                  {preview.playerCount} connected
                </div>
              </div>
            </div>
          )}

          {inviteResult?.status === 'missing' && (
            <div
              role="alert"
              className="rounded-xl bg-amber-500/12 border border-amber-400/40 px-4 py-3 text-xs text-amber-200"
            >
              This invite room has ended or expired. Ask the host for a new link or host your own room.
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/12 border border-rose-500/40 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3"
            >
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={onClearError}
                className="text-xs font-semibold text-rose-200 hover:text-white underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor={nicknameId} className="text-xs font-semibold text-slate-200">
              Your Nickname <span aria-hidden="true" className="text-cyanNeon-400">*</span>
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
              className="w-full px-3.5 py-2.5 min-h-[46px] rounded-xl bg-[#090B11] border border-white/[0.12] focus:border-cyanNeon-400/70 text-sm text-white placeholder-slate-500 transition"
            />
            <span id={nicknameHelpId} className="text-[11px] text-slate-400">
              Up to 20 characters shown in the waiting room and scoreboard.
            </span>
            {nicknameError && (
              <p id={nicknameErrId} role="alert" className="text-xs text-rose-400 font-medium mt-0.5">
                {nicknameError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={busy || inviteResult?.status === 'missing'}
            className="w-full py-3 px-5 rounded-xl tactile-play-btn text-sm font-bold text-[#061018] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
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
            className="text-xs text-slate-400 hover:text-cyanNeon-300 underline self-center cursor-pointer"
          >
            Or create your own room / enter another code
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1040px] mx-auto py-2 flex flex-col gap-5">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.14em] text-cyanNeon-300 mb-1">
            <Users size={14} aria-hidden="true" />
            <span>Live Multiplayer Rooms</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Play SurSnap Live with Friends
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Private invite rooms — zero login needed. Host chooses any Indian mix or custom imported playlist.
          </p>
        </div>
      </div>

      {/* Shared Nickname Field */}
      <div className="rounded-2xl bg-[#0E121C]/90 border border-white/[0.08] p-4 sm:p-5">
        <div className="flex flex-col gap-1.5 max-w-md">
          <label htmlFor={nicknameId} className="text-xs font-semibold text-slate-200">
            Your Nickname <span aria-hidden="true" className="text-cyanNeon-400">*</span>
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
            enterKeyHint="next"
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
            placeholder="e.g. Yashpreet"
            className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl bg-[#090B11] border border-white/[0.12] focus:border-cyanNeon-400/70 text-sm text-white placeholder-slate-500 transition"
          />
          <span id={nicknameHelpId} className="text-[11px] text-slate-400">
            Up to 20 characters shown on the room scoreboard.
          </span>
          {nicknameError && (
            <p id={nicknameErrId} role="alert" className="text-xs text-rose-400 font-medium mt-0.5">
              {nicknameError}
            </p>
          )}
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/12 border border-rose-500/40 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-3"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={onClearError}
            className="text-xs font-semibold text-rose-200 hover:text-white underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Two Cards: Create vs Join */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-5 items-start">
        {/* CREATE ROOM */}
        <form
          onSubmit={handleCreateSubmit}
          aria-labelledby={createHeadingId}
          noValidate
          className="rounded-2xl bg-[#0E121C]/90 border border-white/[0.08] p-5 flex flex-col gap-5 shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id={createHeadingId} className="text-base font-bold text-white flex items-center gap-2">
              <PlusCircle size={17} className="text-cyanNeon-400" aria-hidden="true" />
              <span>Create a Private Room</span>
            </h2>
            <span className="text-[11px] font-mono uppercase tracking-wider text-cyanNeon-300 bg-cyanNeon-500/10 border border-cyanNeon-400/25 px-2 py-0.5 rounded-md">
              Host Controls
            </span>
          </div>

          {/* Game Mode Radio Fieldset */}
          <fieldset className="flex flex-col gap-2">
            <legend className="text-xs font-semibold text-slate-200 mb-1.5">Game Mode</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {MODE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const checked = mode === opt.id;
                const radioId = `mp-mode-${opt.id}`;
                return (
                  <label
                    key={opt.id}
                    htmlFor={radioId}
                    className={`rounded-xl border p-3 cursor-pointer transition flex flex-col gap-1.5 focus-within:outline-2 focus-within:outline-cyanNeon-400 focus-within:outline-offset-2 ${
                      checked
                        ? 'bg-cyanNeon-500/[0.12] border-cyanNeon-400/60 text-white shadow-[0_0_20px_-6px_rgba(6,182,212,0.4)]'
                        : 'bg-[#090B11] border-white/[0.08] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <input
                      id={radioId}
                      type="radio"
                      name="roomMode"
                      value={opt.id}
                      checked={checked}
                      onChange={() => setMode(opt.id)}
                      className="visually-hidden"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold flex items-center gap-1.5">
                        <Icon
                          size={14}
                          className={checked ? 'text-cyanNeon-300' : 'text-slate-400'}
                          aria-hidden="true"
                        />
                        <span>{opt.label}</span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                          checked ? 'border-cyanNeon-400 bg-cyanNeon-400' : 'border-slate-500'
                        }`}
                      >
                        {checked && <span className="w-1.5 h-1.5 rounded-full bg-[#090B11]" />}
                      </span>
                    </div>
                    <span className="text-[11px] leading-snug text-slate-400">{opt.summary}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Song Pack Select (or Krillion Variant for Deep Dive) */}
          <div className="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr] gap-4 items-start">
            {mode === 'deep-dive' ? (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="text-xs font-semibold text-slate-200 mb-1">
                  Deep Dive Scoring Rule
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        val: 'deep-dive',
                        label: 'Deep Dive (Rare)',
                        desc: 'Obscure = higher · Same pick = -50%',
                      },
                      {
                        val: 'crowd-pleaser',
                        label: 'Crowd Pleaser',
                        desc: 'Popular #1 answers = 1000 pts',
                      },
                    ] as const
                  ).map((opt) => {
                    const checked = deepDiveVariant === opt.val;
                    const id = `mp-dd-${opt.val}`;
                    return (
                      <label
                        key={id}
                        htmlFor={id}
                        className={`p-2.5 rounded-xl border flex flex-col gap-0.5 cursor-pointer transition ${
                          checked
                            ? 'bg-cyanNeon-500/20 border-cyanNeon-400 text-cyanNeon-100'
                            : 'bg-[#090B11] border-white/[0.1] text-slate-400 hover:text-white'
                        }`}
                      >
                        <input
                          id={id}
                          type="radio"
                          name="deepDiveVariant"
                          checked={checked}
                          onChange={() => setDeepDiveVariant(opt.val)}
                          className="visually-hidden"
                        />
                        <span className="text-xs font-bold text-white">{opt.label}</span>
                        <span className="text-[10px] text-slate-400">{opt.desc}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ) : (
              <PackMultiPicker
                categories={CATEGORIES}
                packCounts={BUILTIN_PACK_COUNTS}
                customPlaylists={customPlaylists}
                selectedPackIds={packIds}
                onChange={(nextIds) => setPackIds(nextIds)}
              />
            )}

            {/* Rounds Radio Fieldset */}
            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-xs font-semibold text-slate-200 mb-1">Rounds</legend>
              <div className="grid grid-cols-3 gap-2">
                {ROUND_OPTIONS.map((count) => {
                  const checked = roundCount === count;
                  const radioId = `mp-rounds-${count}`;
                  return (
                    <label
                      key={count}
                      htmlFor={radioId}
                      className={`min-h-[44px] rounded-xl border flex items-center justify-center text-xs font-mono font-bold cursor-pointer transition focus-within:outline-2 focus-within:outline-cyanNeon-400 focus-within:outline-offset-2 ${
                        checked
                          ? 'bg-cyanNeon-500/20 border-cyanNeon-400 text-cyanNeon-200'
                          : 'bg-[#090B11] border-white/[0.1] text-slate-400 hover:text-white'
                      }`}
                    >
                      <input
                        id={radioId}
                        type="radio"
                        name="roundCount"
                        value={count}
                        checked={checked}
                        onChange={() => setRoundCount(count)}
                        className="visually-hidden"
                      />
                      <span>{count}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* Next Skip / Round Timer & Buzz Time Settings */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-xs font-semibold text-slate-200 mb-1">
                {mode === 'speed-race' ? 'Round Timer' : 'Auto-Skip Timer'}
              </legend>
              <div className="grid grid-cols-4 gap-2">
                {STEP_TIMER_PRESETS.map((sec) => {
                  const checked = stepTimerSec === sec;
                  const radioId = `mp-step-timer-${sec}`;
                  return (
                    <label
                      key={sec}
                      htmlFor={radioId}
                      className={`min-h-[42px] px-1.5 rounded-xl border flex items-center justify-center text-[11px] font-mono font-bold cursor-pointer transition focus-within:outline-2 focus-within:outline-cyanNeon-400 focus-within:outline-offset-2 ${
                        checked
                          ? 'bg-cyanNeon-500/20 border-cyanNeon-400 text-cyanNeon-200'
                          : 'bg-[#090B11] border-white/[0.1] text-slate-400 hover:text-white'
                      }`}
                    >
                      <input
                        id={radioId}
                        type="radio"
                        name="stepTimerSec"
                        value={sec}
                        checked={checked}
                        onChange={() => setStepTimerSec(sec)}
                        className="visually-hidden"
                      />
                      <span>{sec === 0 ? 'Vote ∞' : `${sec}s`}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {mode === 'buzz-in' && (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="text-xs font-semibold text-slate-200 mb-1">
                  Buzz Guess Time
                </legend>
                <div className="grid grid-cols-5 gap-1.5">
                  {BUZZ_TIME_PRESETS.map((sec) => {
                    const checked = buzzTimeSec === sec;
                    const radioId = `mp-buzz-time-${sec}`;
                    return (
                      <label
                        key={sec}
                        htmlFor={radioId}
                        className={`min-h-[42px] rounded-xl border flex items-center justify-center text-[11px] font-mono font-bold cursor-pointer transition focus-within:outline-2 focus-within:outline-cyanNeon-400 focus-within:outline-offset-2 ${
                          checked
                            ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                            : 'bg-[#090B11] border-white/[0.1] text-slate-400 hover:text-white'
                        }`}
                      >
                        <input
                          id={radioId}
                          type="radio"
                          name="buzzTimeSec"
                          value={sec}
                          checked={checked}
                          onChange={() => setBuzzTimeSec(sec)}
                          className="visually-hidden"
                        />
                        <span>{sec}s</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
          </div>

          {/* Match Format: Team Mode + Snippet Start (Intro vs Hook) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-xs font-semibold text-slate-200 mb-1">
                Match Format
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { val: false, label: 'Free-for-All' },
                  { val: true, label: '2 Teams' },
                ].map((opt) => {
                  const checked = teamMode === opt.val;
                  const teamRadioId = `mp-team-mode-${opt.val ? 'teams' : 'ffa'}`;
                  return (
                    <label
                      key={teamRadioId}
                      htmlFor={teamRadioId}
                      className={`min-h-[42px] px-2.5 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer transition focus-within:outline-2 focus-within:outline-cyanNeon-400 focus-within:outline-offset-2 ${
                        checked
                          ? 'bg-cyanNeon-500/20 border-cyanNeon-400 text-cyanNeon-200'
                          : 'bg-[#090B11] border-white/[0.1] text-slate-400 hover:text-white'
                      }`}
                    >
                      <input
                        id={teamRadioId}
                        type="radio"
                        name="teamMode"
                        checked={checked}
                        onChange={() => setTeamMode(opt.val)}
                        className="visually-hidden"
                      />
                      <Users size={13} aria-hidden="true" />
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-xs font-semibold text-slate-200 mb-1">
                Audio Start
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { val: 'intro', label: 'Intro (0s)' },
                    { val: 'hook', label: 'Hook (~14s)' },
                  ] as const
                ).map((opt) => {
                  const checked = snippetOrigin === opt.val;
                  const origId = `mp-origin-${opt.val}`;
                  return (
                    <label
                      key={origId}
                      htmlFor={origId}
                      className={`min-h-[42px] px-2.5 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer transition focus-within:outline-2 focus-within:outline-cyanNeon-400 focus-within:outline-offset-2 ${
                        checked
                          ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                          : 'bg-[#090B11] border-white/[0.1] text-slate-400 hover:text-white'
                      }`}
                    >
                      <input
                        id={origId}
                        type="radio"
                        name="snippetOrigin"
                        checked={checked}
                        onChange={() => setSnippetOrigin(opt.val)}
                        className="visually-hidden"
                      />
                      {opt.val === 'hook' && <Flame size={13} aria-hidden="true" />}
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* Room Visibility */}
          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-xs font-semibold text-slate-200 mb-1">
              Room Visibility
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                {
                  val: false,
                  title: 'Private (Invite Only)',
                  desc: 'Only friends with your code or link can join.',
                },
                {
                  val: true,
                  title: 'Public Room',
                  desc: 'Listed in Open Public Rooms while waiting in lobby.',
                },
              ].map((opt) => {
                const checked = isPublic === opt.val;
                const visId = `mp-vis-${opt.val ? 'public' : 'private'}`;
                return (
                  <label
                    key={visId}
                    htmlFor={visId}
                    className={`rounded-xl border p-3 cursor-pointer transition flex items-start gap-2.5 focus-within:outline-2 focus-within:outline-cyanNeon-400 focus-within:outline-offset-2 ${
                      checked
                        ? 'bg-cyanNeon-500/[0.12] border-cyanNeon-400/55 text-white'
                        : 'bg-[#090B11] border-white/[0.08] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <input
                      id={visId}
                      type="radio"
                      name="roomVisibility"
                      checked={checked}
                      onChange={() => setIsPublic(opt.val)}
                      className="visually-hidden"
                    />
                    <span className="mt-0.5 text-cyanNeon-300 shrink-0" aria-hidden="true">
                      {opt.val ? <Globe size={15} /> : <Lock size={15} />}
                    </span>
                    <span className="flex flex-col gap-0.5 min-w-0">
                      <span className="text-xs font-bold">{opt.title}</span>
                      <span className="text-[11px] text-slate-400 leading-snug">{opt.desc}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 px-5 rounded-xl tactile-play-btn text-sm font-bold text-[#061018] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Headphones size={17} aria-hidden="true" />
            <span>{busy ? 'Creating Room...' : 'Create Room'}</span>
          </button>
        </form>

        {/* JOIN BY CODE + OPEN PUBLIC ROOMS */}
        <div className="flex flex-col gap-5">
          <form
            onSubmit={handleJoinSubmit}
            aria-labelledby={joinHeadingId}
            noValidate
            className="rounded-2xl bg-[#0E121C]/90 border border-white/[0.08] p-5 flex flex-col gap-4 shadow-lg"
          >
            <div>
              <h2 id={joinHeadingId} className="text-base font-bold text-white flex items-center gap-2">
                <Users size={17} className="text-cyanNeon-400" aria-hidden="true" />
                <span>Join with Code</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Got a 4-letter code or invite link from a friend? Enter it below.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={roomCodeId} className="text-xs font-semibold text-slate-200">
                Room Code <span aria-hidden="true" className="text-cyanNeon-400">*</span>
              </label>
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
                aria-invalid={joinCodeError ? 'true' : undefined}
                aria-describedby={joinCodeError ? roomCodeErrId : undefined}
                onChange={(e) => {
                  setJoinCode(e.target.value.toUpperCase());
                  if (joinCodeError) setJoinCodeError(null);
                  if (errorMessage) onClearError();
                }}
                placeholder="SURS"
                className="w-full px-4 py-3 min-h-[48px] rounded-xl bg-[#090B11] border border-white/[0.12] focus:border-cyanNeon-400/70 font-mono text-lg font-bold tracking-[0.25em] uppercase text-white placeholder-slate-600 transition"
              />
              {joinCodeError && (
                <p id={roomCodeErrId} role="alert" className="text-xs text-rose-400 font-medium">
                  {joinCodeError}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 px-5 rounded-xl bg-white/[0.08] hover:bg-cyanNeon-500/20 border border-white/[0.14] hover:border-cyanNeon-400/50 text-sm font-bold text-white transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <span>{busy ? 'Joining...' : 'Join Room'}</span>
            </button>
          </form>

          {/* OPEN PUBLIC ROOMS BROWSER */}
          <section
            aria-label="Open Public Rooms"
            className="rounded-2xl bg-[#0E121C]/90 border border-white/[0.08] p-5 flex flex-col gap-3 shadow-lg"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Globe size={16} className="text-emerald-400" aria-hidden="true" />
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
                className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
              <p className="text-xs text-slate-400 py-2">
                No public lobbies open right now. Create a Public Room to let anyone join!
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {publicRooms.map((r) => {
                  const modeLabel =
                    MODE_OPTIONS.find((m) => m.id === r.mode)?.label ?? 'Live Match';
                  return (
                    <li
                      key={r.code}
                      className="rounded-xl bg-[#090B11] border border-white/[0.08] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-cyanNeon-300">
                            #{r.code}
                          </span>
                          <span className="text-xs font-semibold text-white truncate">
                            {r.hostName}&apos;s Room
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.05] text-slate-300">
                            {r.playerCount}/{r.maxPlayers}
                          </span>
                          {r.teamMode && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyanNeon-500/15 border border-cyanNeon-400/30 text-cyanNeon-300">
                              2 Teams
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {modeLabel} · {r.packName} · {r.roundCount} rounds
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleJoinPublicRoom(r.code)}
                        className="px-3 py-1.5 min-h-[36px] rounded-lg bg-cyanNeon-500/20 hover:bg-cyanNeon-500/35 border border-cyanNeon-400/45 text-xs font-bold text-cyanNeon-200 shrink-0 transition cursor-pointer disabled:opacity-50"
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
      </div>
    </div>
  );
}
