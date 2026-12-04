import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  Film,
  Gamepad2,
  Music,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Swords,
  Trophy,
  Tv,
  Volume2,
} from 'lucide-react';
import {
  fetchSaveOneVotes,
  loadSaveOneDeck,
  submitSaveOneVote,
} from '../../data/saveOneClient';
import type { AudioEngine } from '../../services/audioEngine';
import { resolveTrackPreview, resolveVerifiedMediaTheme } from '../../services/itunes';
import type {
  DeathmatchMatch,
  SaveOneDeckId,
  SaveOneItem,
  SaveOneSpanId,
  SaveOneVotesMap,
  SaveOneYearBucket,
} from '../../types/saveOne';
import {
  SAVE_ONE_DECKS,
  SAVE_ONE_SPANS,
  computeOptionPercentages,
  createDeathmatchRound,
  extractRoundWinners,
  filterBucketsBySpan,
} from '../../utils/saveOneEngine';

interface SaveOneViewProps {
  audioEngine: AudioEngine;
  onBackHome: () => void;
}

type StageMode = 'setup' | 'picking' | 'summary' | 'deathmatch' | 'champion';

function getDeckIcon(group: 'games' | 'movies' | 'tv' | 'music') {
  switch (group) {
    case 'games':
      return Gamepad2;
    case 'movies':
      return Film;
    case 'tv':
      return Tv;
    default:
      return Music;
  }
}

export function SaveOneView({ audioEngine, onBackHome }: SaveOneViewProps) {
  const [deckId, setDeckId] = useState<SaveOneDeckId>('games');
  const [span, setSpan] = useState<SaveOneSpanId>('all');
  const [optionsPerYear, setOptionsPerYear] = useState<4 | 6 | 8>(8);

  const [rawBuckets, setRawBuckets] = useState<SaveOneYearBucket[]>([]);
  const [votesByYear, setVotesByYear] = useState<SaveOneVotesMap>({});
  const [totalDeckVotes, setTotalDeckVotes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [yearIdx, setYearIdx] = useState(0);
  const [picksByYear, setPicksByYear] = useState<Record<number, SaveOneItem>>({});
  const [stage, setStage] = useState<StageMode>('setup');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Focused card + audio preview state (clicking poster focuses + plays theme; Save button votes)
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [playingItemId, setPlayingItemId] = useState<string | null>(null);
  const [loadingAudioItemId, setLoadingAudioItemId] = useState<string | null>(null);
  const [noThemeItemIds, setNoThemeItemIds] = useState<Record<string, boolean>>({});
  const [nowPlayingLabel, setNowPlayingLabel] = useState<string | null>(null);

  const previewAbortRef = useRef<AbortController | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  // Deathmatch state
  const [dmMatches, setDmMatches] = useState<DeathmatchMatch[]>([]);
  const [dmMatchIdx, setDmMatchIdx] = useState(0);
  const [champion, setChampion] = useState<SaveOneItem | null>(null);

  const activeDeck = useMemo(
    () => SAVE_ONE_DECKS.find((d) => d.id === deckId) ?? SAVE_ONE_DECKS[0]!,
    [deckId],
  );

  const buckets = useMemo(
    () => filterBucketsBySpan(rawBuckets, span, optionsPerYear),
    [rawBuckets, span, optionsPerYear],
  );

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  const stopAudioPreview = useCallback(() => {
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    audioEngine.stop();
    setPlayingItemId(null);
    setLoadingAudioItemId(null);
    setNowPlayingLabel(null);
  }, [audioEngine]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [deckBuckets, voteRes] = await Promise.all([
          loadSaveOneDeck(deckId),
          fetchSaveOneVotes(deckId),
        ]);
        if (cancelled) return;
        setRawBuckets(deckBuckets);
        setVotesByYear(voteRes.countsByYear);
        setTotalDeckVotes(voteRes.totalVotes);
        setYearIdx(0);
        setPicksByYear({});
        setFocusedItemId(null);
        setDmMatches([]);
        setDmMatchIdx(0);
        setChampion(null);
        setLoadError(null);
      } catch (err) {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load Save One deck.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
      clearAutoAdvance();
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
      audioEngine.stop();
    };
  }, [audioEngine, clearAutoAdvance, deckId]);

  const currentBucket = buckets[yearIdx] ?? null;
  const activeOptionIds = useMemo(
    () => currentBucket?.items.map((item) => item.id) ?? [],
    [currentBucket],
  );

  const currentShareData = useMemo(() => {
    if (!currentBucket) return { shares: {}, totalVotes: 0 };
    return computeOptionPercentages(
      votesByYear[String(currentBucket.year)],
      activeOptionIds,
    );
  }, [activeOptionIds, currentBucket, votesByYear]);

  const advanceYear = useCallback(() => {
    clearAutoAdvance();
    stopAudioPreview();
    setFocusedItemId(null);
    if (yearIdx + 1 < buckets.length) {
      setYearIdx((prev) => prev + 1);
    } else {
      setStage('summary');
    }
  }, [buckets.length, clearAutoAdvance, stopAudioPreview, yearIdx]);

  const handleToggleAndFocusAudio = useCallback(
    async (item: SaveOneItem) => {
      setFocusedItemId(item.id);

      if (playingItemId === item.id || loadingAudioItemId === item.id) {
        stopAudioPreview();
        return;
      }

      if (noThemeItemIds[item.id]) {
        stopAudioPreview();
        return;
      }

      stopAudioPreview();
      const controller = new AbortController();
      previewAbortRef.current = controller;
      setLoadingAudioItemId(item.id);

      try {
        const resolved = item.trackId
          ? await resolveTrackPreview(
              item.trackId,
              item.fallbackQuery ?? `${item.title} ${item.subtitle}`,
              controller.signal,
            )
          : await resolveVerifiedMediaTheme(
              item.id,
              item.title,
              item.year,
              activeDeck.group,
              deckId === 'movies-bollywood',
              controller.signal,
            );

        if (controller.signal.aborted) return;

        if (!resolved || !resolved.previewUrl) {
          setLoadingAudioItemId(null);
          setNoThemeItemIds((prev) => ({ ...prev, [item.id]: true }));
          return;
        }

        const buf = await audioEngine.loadBuffer(resolved.previewUrl, controller.signal);
        if (controller.signal.aborted) return;

        const startAt = buf.duration > 18 ? 10 : 0;
        const endAt = Math.min(buf.duration, startAt + 15);
        setPlayingItemId(item.id);
        setLoadingAudioItemId(null);
        setNowPlayingLabel(`${resolved.trackName} (${resolved.artistName})`);
        void audioEngine.playSnippet(
          buf,
          endAt,
          () => {},
          () => {
            setPlayingItemId(null);
            setNowPlayingLabel(null);
          },
          startAt,
        );
      } catch {
        if (!controller.signal.aborted) {
          setLoadingAudioItemId(null);
          setPlayingItemId(null);
          setNowPlayingLabel(null);
          setNoThemeItemIds((prev) => ({ ...prev, [item.id]: true }));
        }
      }
    },
    [
      activeDeck.group,
      audioEngine,
      deckId,
      loadingAudioItemId,
      noThemeItemIds,
      playingItemId,
      stopAudioPreview,
    ],
  );

  const handleSaveVote = useCallback(
    async (item: SaveOneItem) => {
      if (!currentBucket || stage !== 'picking') return;
      const targetYear = currentBucket.year;

      // Enforce strictly 1 vote per year
      if (picksByYear[targetYear]) return;

      clearAutoAdvance();
      setFocusedItemId(item.id);
      setPicksByYear((prev) => ({ ...prev, [targetYear]: item }));

      const serverRes = await submitSaveOneVote(deckId, targetYear, item.id);
      if (serverRes) {
        setVotesByYear((prev) => ({
          ...prev,
          [String(targetYear)]: serverRes.yearCounts,
        }));
        if (!serverRes.alreadyVoted) {
          setTotalDeckVotes((prev) => prev + 1);
        }
      } else {
        setVotesByYear((prev) => {
          const key = String(targetYear);
          const yearMap = { ...(prev[key] ?? {}) };
          yearMap[item.id] = (yearMap[item.id] ?? 0) + 1;
          return { ...prev, [key]: yearMap };
        });
        setTotalDeckVotes((prev) => prev + 1);
      }

      autoAdvanceTimerRef.current = window.setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        stopAudioPreview();
        setFocusedItemId(null);
        if (yearIdx + 1 < buckets.length) {
          setYearIdx((prev) => prev + 1);
        } else {
          setStage('summary');
        }
      }, 1150);
    },
    [
      buckets.length,
      clearAutoAdvance,
      currentBucket,
      deckId,
      picksByYear,
      stage,
      stopAudioPreview,
      yearIdx,
    ],
  );

  // Keyboard shortcuts while actively picking: 1-8 focus/play poster; Enter/S saves focused; Space toggles next when voted
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (stage !== 'picking' || !currentBucket) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      const alreadyPicked = Boolean(picksByYear[currentBucket.year]);
      const num = Number(e.key);
      if (num >= 1 && num <= currentBucket.items.length) {
        e.preventDefault();
        const item = currentBucket.items[num - 1];
        if (item) void handleToggleAndFocusAudio(item);
        return;
      }

      if (!alreadyPicked && e.key === 'Enter' && focusedItemId) {
        const focused = currentBucket.items.find((i) => i.id === focusedItemId);
        if (focused) {
          e.preventDefault();
          void handleSaveVote(focused);
        }
        return;
      }

      if ((e.key === 'Enter' || e.code === 'Space') && alreadyPicked) {
        e.preventDefault();
        advanceYear();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    advanceYear,
    currentBucket,
    focusedItemId,
    handleSaveVote,
    handleToggleAndFocusAudio,
    picksByYear,
    stage,
  ]);

  const savedOrderedList = useMemo(
    () =>
      buckets
        .map((b) => picksByYear[b.year])
        .filter((item): item is SaveOneItem => Boolean(item)),
    [buckets, picksByYear],
  );

  const handleStartGame = () => {
    if (buckets.length === 0) return;
    clearAutoAdvance();
    stopAudioPreview();
    setYearIdx(0);
    setPicksByYear({});
    setFocusedItemId(null);
    setDmMatches([]);
    setDmMatchIdx(0);
    setChampion(null);
    setStage('picking');
  };

  const handleStartDeathmatch = () => {
    clearAutoAdvance();
    stopAudioPreview();
    setFocusedItemId(null);
    if (savedOrderedList.length === 0) return;
    if (savedOrderedList.length === 1) {
      setChampion(savedOrderedList[0]!);
      setStage('champion');
      return;
    }
    const firstRound = createDeathmatchRound(savedOrderedList, 1);
    const firstPlayableIdx = firstRound.findIndex((m) => m.right !== null);
    setDmMatches(firstRound);
    setDmMatchIdx(firstPlayableIdx >= 0 ? firstPlayableIdx : 0);
    setChampion(null);
    setStage('deathmatch');
  };

  const handlePickDeathmatchWinner = (chosen: SaveOneItem) => {
    stopAudioPreview();
    setFocusedItemId(null);
    const updated = dmMatches.map((m, idx) =>
      idx === dmMatchIdx ? { ...m, winnerId: chosen.id } : m,
    );

    const nextPending = updated.findIndex(
      (m, idx) => idx > dmMatchIdx && m.right !== null && !m.winnerId,
    );
    if (nextPending !== -1) {
      setDmMatches(updated);
      setDmMatchIdx(nextPending);
      return;
    }

    const roundWinners = extractRoundWinners(updated);
    if (roundWinners.length <= 1) {
      setChampion(roundWinners[0] ?? chosen);
      setStage('champion');
      return;
    }

    const nextRound = createDeathmatchRound(roundWinners, (updated[0]?.roundNumber ?? 1) + 1);
    const nextPlayable = nextRound.findIndex((m) => m.right !== null);
    setDmMatches(nextRound);
    setDmMatchIdx(nextPlayable >= 0 ? nextPlayable : 0);
  };

  const handleDownloadSummaryPng = () => {
    if (savedOrderedList.length === 0) return;
    const cols = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(savedOrderedList.length))));
    const rows = Math.ceil(savedOrderedList.length / cols);
    const cellW = 190;
    const cellH = 76;
    const padX = 36;
    const headerH = 92;
    const width = padX * 2 + cols * cellW + (cols - 1) * 12;
    const height = headerH + rows * cellH + (rows - 1) * 10 + 42;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#1B1613';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#D4A359';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`MEHFIL SAVE ONE / ${activeDeck.label.toUpperCase()}`, padX, 38);

    ctx.fillStyle = '#F3ECE1';
    ctx.font = 'bold 26px serif';
    ctx.fillText(
      champion
        ? `Champion: ${champion.title} (${champion.year})`
        : `Saved ${savedOrderedList.length} Years`,
      padX,
      70,
    );

    savedOrderedList.forEach((item, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padX + col * (cellW + 12);
      const y = headerH + row * (cellH + 10);

      ctx.fillStyle = champion?.id === item.id ? '#312823' : '#261F1B';
      ctx.fillRect(x, y, cellW, cellH);
      ctx.strokeStyle = champion?.id === item.id ? '#D96B43' : '#443831';
      ctx.strokeRect(x, y, cellW, cellH);

      ctx.fillStyle = '#D4A359';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(String(item.year), x + 10, y + 22);

      ctx.fillStyle = '#F3ECE1';
      ctx.font = 'bold 13px sans-serif';
      const titleLine = item.title.length > 22 ? `${item.title.slice(0, 21)}...` : item.title;
      ctx.fillText(titleLine, x + 10, y + 48);
    });

    const link = document.createElement('a');
    link.download = `mehfil-save-one-${deckId}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleBackToSetup = () => {
    clearAutoAdvance();
    stopAudioPreview();
    setFocusedItemId(null);
    setStage('setup');
  };

  const currentMatch = dmMatches[dmMatchIdx] ?? null;
  const activeGridColsClass =
    optionsPerYear === 6
      ? 'grid-cols-2 md:grid-cols-3'
      : 'grid-cols-2 md:grid-cols-4';

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col gap-4">
      {/* SETUP / SELECTION SCREEN */}
      {stage === 'setup' && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brass-taupe pb-4">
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
                <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-ochre">
                  Save One Studio
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-normal text-cream leading-tight">
                  Choose Category &amp; Setup
                </h1>
              </div>
            </div>

            <span className="px-2.5 py-1 rounded-sm bg-mahogany border border-brass-taupe font-mono text-[11px] text-sand">
              Deck Votes: <strong className="text-ochre tabular-nums">{totalDeckVotes}</strong>
            </span>
          </div>

          <section aria-label="Select Save One Category" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {SAVE_ONE_DECKS.map((deck) => {
              const Icon = getDeckIcon(deck.group);
              const active = deck.id === deckId;
              return (
                <button
                  key={deck.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (deck.id === deckId) return;
                    clearAutoAdvance();
                    stopAudioPreview();
                    setLoading(true);
                    setLoadError(null);
                    setDeckId(deck.id);
                  }}
                  className={`rounded-sm border p-4 text-left transition cursor-pointer flex flex-col justify-between gap-2.5 ${
                    active
                      ? 'bg-umber border-terracotta text-cream'
                      : 'bg-mahogany border-brass-taupe text-sand hover:border-bronze hover:text-cream'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-ochre">
                      <Icon size={14} aria-hidden="true" />
                      <span>{deck.tag}</span>
                    </span>
                    {active && (
                      <span className="px-1.5 py-0.5 rounded-sm bg-terracotta text-espresso font-mono text-[9px] font-bold uppercase">
                        Selected
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="font-display text-lg text-cream leading-snug">{deck.label}</div>
                    <p className="text-xs text-sand mt-1 line-clamp-2">{deck.description}</p>
                  </div>
                </button>
              );
            })}
          </section>

          <section className="rounded-sm bg-mahogany border border-brass-taupe p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Decade filter">
                <span className="text-[11px] font-mono uppercase text-clay mr-1">Era:</span>
                {SAVE_ONE_SPANS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={span === s.id}
                    onClick={() => setSpan(s.id)}
                    className={`px-2.5 py-1 rounded-sm border text-xs font-mono cursor-pointer transition ${
                      span === s.id
                        ? 'bg-umber border-terracotta text-cream font-bold'
                        : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 text-xs font-mono" role="group" aria-label="Cards per year">
                <span className="text-clay uppercase text-[11px] mr-1">Cards:</span>
                {([4, 6, 8] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    aria-pressed={optionsPerYear === cnt}
                    onClick={() => setOptionsPerYear(cnt)}
                    className={`px-2.5 py-1 rounded-sm border cursor-pointer ${
                      optionsPerYear === cnt
                        ? 'bg-umber border-ochre text-ochre font-bold'
                        : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={loading || Boolean(loadError) || buckets.length === 0}
              onClick={handleStartGame}
              className="px-6 py-3 rounded-sm bg-terracotta hover:bg-terracotta-warm text-espresso text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer analog-btn disabled:opacity-50"
            >
              <Play size={16} fill="currentColor" aria-hidden="true" />
              <span>
                {loading
                  ? `Loading ${activeDeck.label}...`
                  : `Start ${activeDeck.label} (${buckets.length} Years)`}
              </span>
            </button>
          </section>

          {loadError && (
            <div className="rounded-sm bg-rust/15 border border-rust/50 p-4 text-xs text-cream">
              {loadError}
            </div>
          )}
        </div>
      )}

      {/* ZERO-SCROLL ACTIVE PICKING ARENA: CLICK POSTER -> HEAR THEME -> CLICK SAVE */}
      {stage === 'picking' && currentBucket && (() => {
        const currentPick = picksByYear[currentBucket.year];
        const hasPicked = Boolean(currentPick);
        const progressPct = Math.round(((yearIdx + (hasPicked ? 1 : 0)) / buckets.length) * 100);

        return (
          <div className="flex flex-col gap-3">
            {/* Compact Single-Row Game HUD */}
            <div className="rounded-sm bg-mahogany border border-brass-taupe px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={handleBackToSetup}
                  className="px-2.5 py-1 rounded-sm bg-espresso hover:bg-umber border border-bronze text-[11px] font-mono uppercase text-sand hover:text-cream inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <SlidersHorizontal size={12} aria-hidden="true" />
                  <span>Setup</span>
                </button>
                <div className="flex items-baseline gap-2.5 min-w-0">
                  <span className="font-display text-3xl sm:text-4xl text-cream tabular-nums leading-none">
                    {currentBucket.year}
                  </span>
                  <span className="text-xs font-mono text-ochre truncate">
                    {activeDeck.label} · {yearIdx + 1}/{buckets.length}
                  </span>
                </div>
                {nowPlayingLabel && (
                  <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-espresso border border-terracotta/55 text-[11px] font-mono text-terracotta-warm truncate max-w-xs">
                    <Volume2 size={12} aria-hidden="true" />
                    <span className="truncate">{nowPlayingLabel}</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5 ml-auto">
                <div className="hidden sm:block w-24 h-1.5 bg-espresso border border-brass-taupe overflow-clip">
                  <div
                    className="h-full bg-terracotta transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                {savedOrderedList.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearAutoAdvance();
                      stopAudioPreview();
                      setStage('summary');
                    }}
                    className="px-2.5 py-1 rounded-sm bg-espresso hover:bg-umber border border-bronze text-[11px] font-mono uppercase text-sand hover:text-cream cursor-pointer"
                  >
                    Finish ({savedOrderedList.length})
                  </button>
                )}
                {hasPicked && (
                  <button
                    type="button"
                    onClick={advanceYear}
                    className="px-3.5 py-1.5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-espresso text-xs font-bold inline-flex items-center gap-1 cursor-pointer analog-btn"
                  >
                    <span>{yearIdx + 1 < buckets.length ? 'Next' : 'Summary'}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {/* Cards Grid (4, 6, or 8 cards fit inside one viewport) */}
            <div className={`grid ${activeGridColsClass} gap-3`}>
              {currentBucket.items.map((item, idx) => {
                const isChosen = currentPick?.id === item.id;
                const isFocused = focusedItemId === item.id;
                const isPlayingThis = playingItemId === item.id;
                const isLoadingAudioThis = loadingAudioItemId === item.id;
                const hasNoTheme = Boolean(noThemeItemIds[item.id]);
                const share = currentShareData.shares[item.id] ?? { votes: 0, percent: 0 };
                const hasBrokenImg = Boolean(failedImages[item.id]);

                return (
                  <article
                    key={item.id}
                    className={`rounded-sm border bg-mahogany flex flex-col justify-between transition-colors ${
                      isChosen
                        ? 'border-terracotta bg-umber'
                        : isFocused
                          ? 'border-ochre bg-umber/70'
                          : hasPicked
                            ? 'border-brass-taupe/70 opacity-85'
                            : 'border-brass-taupe hover:border-bronze'
                    }`}
                  >
                    {/* Poster Button: Clicking poster plays/toggles its soundtrack & highlights the card WITHOUT saving */}
                    <button
                      type="button"
                      onClick={() => void handleToggleAndFocusAudio(item)}
                      aria-pressed={isFocused}
                      aria-label={`Preview ${item.title}`}
                      className="w-full text-left flex flex-col flex-1 cursor-pointer group focus-visible:outline-2 focus-visible:outline-ochre"
                    >
                      <div className="w-full h-[clamp(104px,20dvh,172px)] bg-espresso relative overflow-clip border-b border-brass-taupe">
                        {item.imageUrl && !hasBrokenImg ? (
                          <img
                            src={item.imageUrl}
                            alt={`${item.title} cover`}
                            fetchPriority={idx < 2 ? 'high' : undefined}
                            onError={() =>
                              setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                            }
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-espresso">
                            <span className="font-display text-2xl text-ochre/80">
                              {item.title.slice(0, 2).toUpperCase()}
                            </span>
                            <span className="text-[10px] font-mono uppercase text-clay mt-0.5">
                              {currentBucket.year}
                            </span>
                          </div>
                        )}

                        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-sm bg-espresso/90 border border-bronze font-mono text-[10px] font-bold text-ochre tabular-nums">
                          {idx + 1}
                        </span>

                        {isChosen ? (
                          <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-sm bg-terracotta text-espresso font-mono text-[10px] font-bold inline-flex items-center gap-1">
                            <Check size={11} aria-hidden="true" />
                            SAVED
                          </span>
                        ) : isPlayingThis ? (
                          <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-sm bg-ochre text-espresso font-mono text-[10px] font-bold inline-flex items-center gap-1">
                            <Pause size={10} aria-hidden="true" />
                            PLAYING
                          </span>
                        ) : isLoadingAudioThis ? (
                          <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-sm bg-espresso/95 border border-ochre text-ochre font-mono text-[10px]">
                            LOADING...
                          </span>
                        ) : isFocused && hasNoTheme ? (
                          <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-sm bg-espresso/95 border border-bronze text-clay font-mono text-[10px]">
                            NO OST
                          </span>
                        ) : item.trackId ? (
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-sm bg-espresso/85 border border-brass-taupe text-ochre font-mono text-[9px] inline-flex items-center gap-1 opacity-90 group-hover:opacity-100">
                            <Play size={9} fill="currentColor" aria-hidden="true" />
                            <span>THEME</span>
                          </span>
                        ) : null}
                      </div>

                      <div className="p-2.5 flex flex-col gap-0.5 flex-1 min-w-0">
                        <h2 className="text-xs sm:text-sm font-bold text-cream leading-snug line-clamp-2">
                          {item.title}
                        </h2>
                        {Boolean(item.trackId) && activeDeck.group === 'music' && (
                          <p className="text-[11px] text-sand truncate">{item.subtitle}</p>
                        )}

                        {hasPicked && (
                          <div className="mt-auto pt-1 flex flex-col gap-1">
                            <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                              <span
                                className={
                                  isChosen ? 'text-terracotta-warm font-bold' : 'text-sand'
                                }
                              >
                                {share.percent}%
                              </span>
                              <span className="text-clay text-[10px]">
                                {share.votes} vote{share.votes === 1 ? '' : 's'}
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-espresso border border-brass-taupe overflow-clip">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  isChosen ? 'bg-terracotta' : 'bg-ochre/65'
                                }`}
                                style={{ width: `${share.percent}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </button>

                    {/* Explicit Save Action: Clicking Save locks the 1-per-year vote */}
                    <footer className="px-2.5 pb-2.5">
                      <button
                        type="button"
                        disabled={hasPicked}
                        aria-disabled={hasPicked}
                        onClick={() => void handleSaveVote(item)}
                        className={`w-full py-1.5 px-2.5 rounded-sm border font-mono text-[11px] uppercase inline-flex items-center justify-center gap-1.5 transition ${
                          isChosen
                            ? 'bg-terracotta border-terracotta text-espresso font-bold cursor-default'
                            : hasPicked
                              ? 'bg-espresso/60 border-brass-taupe/60 text-clay cursor-default'
                              : isFocused
                                ? 'bg-terracotta hover:bg-terracotta-warm border-terracotta text-espresso font-bold cursor-pointer analog-btn'
                                : 'bg-espresso hover:bg-terracotta hover:border-terracotta border-bronze text-sand hover:text-espresso font-semibold cursor-pointer'
                        }`}
                      >
                        <Check size={12} aria-hidden="true" />
                        <span>{isChosen ? 'Saved' : 'Save'}</span>
                      </button>
                    </footer>
                  </article>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* SUMMARY STAGE */}
      {stage === 'summary' && (
        <div className="flex flex-col gap-5">
          <div className="rounded-sm bg-mahogany border border-bronze p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-ochre">
                Timeline Complete · {activeDeck.label}
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-normal text-cream">
                Your {savedOrderedList.length} Saved Picks
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleBackToSetup}
                className="px-3.5 py-2.5 rounded-sm bg-espresso hover:bg-umber border border-bronze text-xs font-mono uppercase text-sand hover:text-cream cursor-pointer"
              >
                Change Mode
              </button>
              <button
                type="button"
                onClick={handleDownloadSummaryPng}
                className="px-4 py-2.5 rounded-sm bg-espresso hover:bg-umber border border-bronze text-xs font-mono uppercase text-cream inline-flex items-center gap-2 cursor-pointer"
              >
                <Download size={14} aria-hidden="true" />
                <span>Download Card PNG</span>
              </button>
              <button
                type="button"
                onClick={handleStartDeathmatch}
                className="px-5 py-2.5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-espresso text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer analog-btn"
              >
                <Swords size={15} aria-hidden="true" />
                <span>Start Deathmatch</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {savedOrderedList.map((item) => {
              const yearShares = computeOptionPercentages(
                votesByYear[String(item.year)],
                [item.id],
              );
              const myVotes = yearShares.shares[item.id]?.votes ?? 0;
              const hasBrokenImg = Boolean(failedImages[item.id]);
              return (
                <article
                  key={`${item.year}-${item.id}`}
                  className="rounded-sm bg-mahogany border border-brass-taupe overflow-clip flex flex-col"
                >
                  <div
                    className={`w-full bg-espresso border-b border-brass-taupe relative ${
                      activeDeck.aspect === 'square' ? 'aspect-square' : 'aspect-[3/4]'
                    }`}
                  >
                    {item.imageUrl && !hasBrokenImg ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        loading="lazy"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-display text-2xl text-ochre">
                        {item.year}
                      </div>
                    )}
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-sm bg-espresso/90 border border-bronze font-mono text-[10px] font-bold text-ochre">
                      {item.year}
                    </span>
                  </div>
                  <div className="p-2.5 flex flex-col gap-0.5">
                    <div className="text-xs font-bold text-cream line-clamp-2">{item.title}</div>
                    <div className="text-[10px] text-clay truncate">
                      {myVotes} community vote{myVotes === 1 ? '' : 's'}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* DEATHMATCH KNOCKOUT STAGE (Click poster to play theme; click Save Champion to advance) */}
      {stage === 'deathmatch' && currentMatch && currentMatch.right && (
        <div className="flex flex-col gap-5 max-w-4xl mx-auto w-full">
          <div className="rounded-sm bg-mahogany border border-bronze p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-ochre inline-flex items-center gap-1.5">
                <Swords size={13} aria-hidden="true" />
                <span>Deathmatch · {currentMatch.roundLabel}</span>
              </span>
              <h2 className="font-display text-2xl font-normal text-cream mt-0.5">
                Which One Survives?
              </h2>
            </div>
            <span className="text-xs text-sand font-mono">
              Matchup {dmMatchIdx + 1} of {dmMatches.length}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-stretch">
            {[currentMatch.left, currentMatch.right].map((side) => {
              const hasBrokenImg = Boolean(failedImages[side.id]);
              const isPlayingSide = playingItemId === side.id;
              const isFocusedSide = focusedItemId === side.id;
              return (
                <article
                  key={side.id}
                  className={`rounded-sm bg-mahogany border transition-colors flex flex-col justify-between ${
                    isFocusedSide ? 'border-ochre bg-umber/70' : 'border-brass-taupe hover:border-bronze'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleToggleAndFocusAudio(side)}
                    className="w-full text-left flex flex-col flex-1 cursor-pointer group"
                  >
                    <div className="w-full h-[clamp(180px,36dvh,320px)] bg-espresso border-b border-brass-taupe relative overflow-clip">
                      {side.imageUrl && !hasBrokenImg ? (
                        <img
                          src={side.imageUrl}
                          alt={side.title}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center font-display text-4xl text-ochre">
                          {side.year}
                        </div>
                      )}
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-sm bg-espresso/90 border border-bronze font-mono text-xs font-bold text-ochre">
                        {side.year}
                      </span>
                      {isPlayingSide && (
                        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-sm bg-ochre text-espresso font-mono text-[11px] font-bold inline-flex items-center gap-1">
                          <Pause size={11} aria-hidden="true" />
                          PLAYING
                        </span>
                      )}
                    </div>
                    <div className="p-4 flex flex-col gap-1">
                      <h3 className="font-display text-xl text-cream">{side.title}</h3>
                      {Boolean(side.trackId) && activeDeck.group === 'music' && (
                        <p className="text-xs text-sand">{side.subtitle}</p>
                      )}
                    </div>
                  </button>

                  <footer className="px-4 pb-4">
                    <button
                      type="button"
                      onClick={() => handlePickDeathmatchWinner(side)}
                      className="w-full py-2.5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-espresso text-xs font-bold font-mono uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer analog-btn"
                    >
                      <Check size={14} aria-hidden="true" />
                      <span>Save Champion</span>
                    </button>
                  </footer>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* CHAMPION STAGE */}
      {stage === 'champion' && champion && (
        <div className="max-w-xl mx-auto w-full rounded-sm bg-mahogany border border-terracotta p-6 text-center flex flex-col items-center gap-4">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.16em] text-ochre">
            <Trophy size={16} aria-hidden="true" />
            <span>Ultimate Survivor · {activeDeck.label}</span>
          </div>

          {champion.imageUrl && !failedImages[champion.id] && (
            <img
              src={champion.imageUrl}
              alt={champion.title}
              className="h-56 w-auto rounded-sm border border-ochre object-cover"
            />
          )}

          <div>
            <span className="px-2.5 py-0.5 rounded-sm bg-espresso border border-bronze font-mono text-xs font-bold text-ochre">
              {champion.year}
            </span>
            <h2 className="font-display text-3xl font-normal text-cream mt-2">
              {champion.title}
            </h2>
            {Boolean(champion.trackId) && activeDeck.group === 'music' && (
              <p className="text-sm text-sand mt-1">{champion.subtitle}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleDownloadSummaryPng}
              className="px-4 py-2.5 rounded-sm bg-espresso hover:bg-umber border border-bronze text-xs font-mono uppercase text-cream inline-flex items-center gap-2 cursor-pointer"
            >
              <Download size={14} aria-hidden="true" />
              <span>Download Card PNG</span>
            </button>
            <button
              type="button"
              onClick={() => setStage('summary')}
              className="px-4 py-2.5 rounded-sm bg-espresso hover:bg-umber border border-bronze text-xs font-mono uppercase text-sand hover:text-cream cursor-pointer"
            >
              All Picks
            </button>
            <button
              type="button"
              onClick={handleBackToSetup}
              className="px-5 py-2.5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-espresso text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer analog-btn"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>New Game</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
