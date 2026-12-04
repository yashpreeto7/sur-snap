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
  Swords,
  Trophy,
  Tv,
} from 'lucide-react';
import {
  fetchSaveOneVotes,
  loadSaveOneDeck,
  submitSaveOneVote,
} from '../../data/saveOneClient';
import type { AudioEngine } from '../../services/audioEngine';
import { resolveTrackPreview } from '../../services/itunes';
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

type StageMode = 'picking' | 'summary' | 'deathmatch' | 'champion';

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
  const [optionsPerYear, setOptionsPerYear] = useState<4 | 6 | 8>(6);

  const [rawBuckets, setRawBuckets] = useState<SaveOneYearBucket[]>([]);
  const [votesByYear, setVotesByYear] = useState<SaveOneVotesMap>({});
  const [totalDeckVotes, setTotalDeckVotes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [yearIdx, setYearIdx] = useState(0);
  const [picksByYear, setPicksByYear] = useState<Record<number, SaveOneItem>>({});
  const [stage, setStage] = useState<StageMode>('picking');
  const [justVotedYear, setJustVotedYear] = useState<number | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Music deck preview player state
  const [playingTrackId, setPlayingTrackId] = useState<number | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<number | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);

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

  const stopAudioPreview = useCallback(() => {
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    audioEngine.stop();
    setPlayingTrackId(null);
    setLoadingAudioId(null);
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
        setStage('picking');
        setJustVotedYear(null);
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
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
      audioEngine.stop();
    };
  }, [audioEngine, deckId]);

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
    stopAudioPreview();
    setJustVotedYear(null);
    if (yearIdx + 1 < buckets.length) {
      setYearIdx((prev) => prev + 1);
    } else {
      setStage('summary');
    }
  }, [buckets.length, stopAudioPreview, yearIdx]);

  const handleSelectOption = useCallback(
    async (item: SaveOneItem) => {
      if (!currentBucket || stage !== 'picking') return;
      const targetYear = currentBucket.year;

      setPicksByYear((prev) => ({ ...prev, [targetYear]: item }));
      setJustVotedYear(targetYear);

      // Optimistic 0% -> 1+ vote counter update immediately
      setVotesByYear((prev) => {
        const key = String(targetYear);
        const yearMap = { ...(prev[key] ?? {}) };
        yearMap[item.id] = (yearMap[item.id] ?? 0) + 1;
        return { ...prev, [key]: yearMap };
      });
      setTotalDeckVotes((prev) => prev + 1);

      const serverRes = await submitSaveOneVote(deckId, targetYear, item.id);
      if (serverRes) {
        setVotesByYear((prev) => ({
          ...prev,
          [String(targetYear)]: serverRes.yearCounts,
        }));
      }
    },
    [currentBucket, deckId, stage],
  );

  const handleTogglePreview = async (item: SaveOneItem) => {
    if (!item.trackId) return;
    if (playingTrackId === item.trackId) {
      stopAudioPreview();
      return;
    }

    stopAudioPreview();
    const controller = new AbortController();
    previewAbortRef.current = controller;
    setLoadingAudioId(item.trackId);

    try {
      const resolved = await resolveTrackPreview(
        item.trackId,
        item.fallbackQuery ?? `${item.title} ${item.subtitle}`,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const buf = await audioEngine.loadBuffer(resolved.previewUrl, controller.signal);
      if (controller.signal.aborted) return;

      const startAt = buf.duration > 18 ? 10 : 0;
      const endAt = Math.min(buf.duration, startAt + 15);
      setPlayingTrackId(item.trackId);
      setLoadingAudioId(null);
      void audioEngine.playSnippet(
        buf,
        endAt,
        () => {},
        () => setPlayingTrackId(null),
        startAt,
      );
    } catch {
      if (!controller.signal.aborted) {
        setLoadingAudioId(null);
        setPlayingTrackId(null);
      }
    }
  };

  // Keyboard shortcuts: 1-8 pick card, Enter/Space advances when already picked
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

      const num = Number(e.key);
      if (num >= 1 && num <= currentBucket.items.length) {
        e.preventDefault();
        const item = currentBucket.items[num - 1];
        if (item && justVotedYear !== currentBucket.year) {
          void handleSelectOption(item);
        }
        return;
      }

      if ((e.key === 'Enter' || e.code === 'Space') && justVotedYear === currentBucket.year) {
        e.preventDefault();
        advanceYear();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [advanceYear, currentBucket, handleSelectOption, justVotedYear, stage]);

  const savedOrderedList = useMemo(
    () =>
      buckets
        .map((b) => picksByYear[b.year])
        .filter((item): item is SaveOneItem => Boolean(item)),
    [buckets, picksByYear],
  );

  const handleStartDeathmatch = () => {
    stopAudioPreview();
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
    const updated = dmMatches.map((m, idx) =>
      idx === dmMatchIdx ? { ...m, winnerId: chosen.id } : m,
    );

    const nextPending = updated.findIndex((m, idx) => idx > dmMatchIdx && m.right !== null && !m.winnerId);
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
    const cellH = 88;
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
      champion ? `Champion: ${champion.title} (${champion.year})` : `Saved ${savedOrderedList.length} Years`,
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
      ctx.fillText(titleLine, x + 10, y + 46);

      ctx.fillStyle = '#B8AA99';
      ctx.font = '11px sans-serif';
      const subLine = item.subtitle.length > 25 ? `${item.subtitle.slice(0, 24)}...` : item.subtitle;
      ctx.fillText(subLine, x + 10, y + 68);
    });

    const link = document.createElement('a');
    link.download = `mehfil-save-one-${deckId}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleRestartDeck = () => {
    stopAudioPreview();
    setYearIdx(0);
    setPicksByYear({});
    setJustVotedYear(null);
    setStage('picking');
    setDmMatches([]);
    setDmMatchIdx(0);
    setChampion(null);
  };

  const currentMatch = dmMatches[dmMatchIdx] ?? null;

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col gap-5 py-1">
      {/* Header + Controls */}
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
              Save One Per Year
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-normal text-cream leading-tight">
              {activeDeck.label}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-sm bg-mahogany border border-brass-taupe font-mono text-[11px] text-sand">
            Total Votes: <strong className="text-ochre tabular-nums">{totalDeckVotes}</strong>
          </span>
          <button
            type="button"
            onClick={handleRestartDeck}
            className="px-3 py-1.5 rounded-sm bg-espresso hover:bg-umber border border-bronze text-xs font-semibold text-sand hover:text-cream inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>Reset Run</span>
          </button>
        </div>
      </div>

      {/* Deck Switcher Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2" role="group" aria-label="Save One Decks">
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
                stopAudioPreview();
                setLoading(true);
                setLoadError(null);
                setDeckId(deck.id);
              }}
              className={`rounded-sm border p-2.5 text-left transition cursor-pointer flex flex-col gap-1 ${
                active
                  ? 'bg-umber border-terracotta text-cream'
                  : 'bg-mahogany border-brass-taupe text-sand hover:border-bronze hover:text-cream'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <Icon
                  size={14}
                  className={active ? 'text-terracotta-warm' : 'text-ochre'}
                  aria-hidden="true"
                />
                <span className="text-[9px] font-mono uppercase tracking-wider text-clay">
                  {deck.tag}
                </span>
              </div>
              <span className="text-xs font-bold leading-snug">{deck.label}</span>
            </button>
          );
        })}
      </div>

      {/* Span + Options per year bar */}
      <div className="rounded-sm bg-mahogany border border-brass-taupe px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Decade filter">
          {SAVE_ONE_SPANS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={span === s.id}
              onClick={() => {
                setSpan(s.id);
                setYearIdx(0);
                setPicksByYear({});
                setJustVotedYear(null);
                setStage('picking');
              }}
              className={`px-2.5 py-1 rounded-sm border text-xs font-mono cursor-pointer transition ${
                span === s.id
                  ? 'bg-terracotta border-terracotta text-espresso font-bold'
                  : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="text-clay">Cards / Year:</span>
          {([4, 6, 8] as const).map((cnt) => (
            <button
              key={cnt}
              type="button"
              aria-pressed={optionsPerYear === cnt}
              onClick={() => {
                setOptionsPerYear(cnt);
                setJustVotedYear(null);
              }}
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

      {loading ? (
        <div className="rounded-sm bg-mahogany border border-brass-taupe p-12 text-center font-mono text-xs text-sand">
          Loading {activeDeck.label} archive...
        </div>
      ) : loadError ? (
        <div className="rounded-sm bg-rust/15 border border-rust/50 p-6 text-center text-sm text-cream">
          {loadError}
        </div>
      ) : buckets.length === 0 ? (
        <div className="rounded-sm bg-mahogany border border-brass-taupe p-8 text-center text-sm text-sand">
          No entries available in this decade span yet. Pick another decade or All Years.
        </div>
      ) : null}

      {/* PICKING STAGE */}
      {!loading && !loadError && stage === 'picking' && currentBucket && (
        <div className="flex flex-col gap-5">
          {/* Year Progress Strip */}
          <div className="rounded-sm bg-mahogany border border-brass-taupe p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-mono">
              <span className="text-ochre uppercase tracking-wider">
                Year {yearIdx + 1} of {buckets.length}
              </span>
              <span className="text-clay">
                Saved {savedOrderedList.length} / {buckets.length}
              </span>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll pb-1">
              {buckets.map((b, idx) => {
                const picked = Boolean(picksByYear[b.year]);
                const isCurr = idx === yearIdx;
                return (
                  <button
                    key={b.year}
                    type="button"
                    onClick={() => {
                      stopAudioPreview();
                      setJustVotedYear(null);
                      setYearIdx(idx);
                    }}
                    className={`px-2 py-1 rounded-sm border font-mono text-[11px] shrink-0 cursor-pointer transition ${
                      isCurr
                        ? 'bg-terracotta border-terracotta text-espresso font-bold'
                        : picked
                          ? 'bg-umber border-sage/60 text-sage'
                          : 'bg-espresso border-brass-taupe text-clay hover:text-cream'
                    }`}
                  >
                    {b.year}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Year Hero */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-display text-5xl sm:text-6xl font-normal text-cream tabular-nums leading-none">
                {currentBucket.year}
              </div>
              <p className="text-xs sm:text-sm text-sand mt-2">
                {justVotedYear === currentBucket.year
                  ? `Saved "${picksByYear[currentBucket.year]?.title}". Community shares update live from real plays.`
                  : `${activeDeck.description} Press 1-${currentBucket.items.length} or tap a card to save one.`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {savedOrderedList.length >= 2 && (
                <button
                  type="button"
                  onClick={() => setStage('summary')}
                  className="px-3.5 py-2 rounded-sm bg-mahogany hover:bg-umber border border-bronze text-xs font-mono uppercase text-ochre cursor-pointer"
                >
                  Finish Early ({savedOrderedList.length})
                </button>
              )}
              {justVotedYear === currentBucket.year && (
                <button
                  type="button"
                  onClick={advanceYear}
                  className="px-5 py-2.5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-espresso text-sm font-bold inline-flex items-center gap-2 cursor-pointer analog-btn"
                >
                  <span>
                    {yearIdx + 1 < buckets.length ? `Next Year (${buckets[yearIdx + 1]?.year})` : 'View Summary'}
                  </span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Poster / Cover Grid (Modern Web Guidance Card Pattern) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {currentBucket.items.map((item, idx) => {
              const chosenId = picksByYear[currentBucket.year]?.id;
              const isChosen = chosenId === item.id;
              const showPercentages = justVotedYear === currentBucket.year || Boolean(chosenId);
              const share = currentShareData.shares[item.id] ?? { votes: 0, percent: 0 };
              const hasBrokenImg = Boolean(failedImages[item.id]);
              const isPlayingThis = Boolean(item.trackId && playingTrackId === item.trackId);
              const isLoadingAudioThis = Boolean(item.trackId && loadingAudioId === item.trackId);

              return (
                <article
                  key={item.id}
                  className={`rounded-sm border bg-mahogany flex flex-col justify-between transition-colors ${
                    isChosen
                      ? 'border-terracotta bg-umber'
                      : 'border-brass-taupe hover:border-bronze'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleSelectOption(item)}
                    className="w-full text-left flex flex-col flex-1 cursor-pointer group focus-visible:outline-2 focus-visible:outline-terracotta"
                  >
                    <div
                      className={`w-full bg-espresso relative overflow-clip border-b border-brass-taupe ${
                        activeDeck.aspect === 'square' ? 'aspect-square' : 'aspect-[3/4]'
                      }`}
                    >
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
                        <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-espresso">
                          <span className="font-display text-3xl text-ochre/80">
                            {item.title.slice(0, 2).toUpperCase()}
                          </span>
                          <span className="text-[10px] font-mono uppercase text-clay mt-1">
                            {currentBucket.year}
                          </span>
                        </div>
                      )}

                      <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-sm bg-espresso/90 border border-bronze font-mono text-[10px] font-bold text-ochre tabular-nums">
                        {idx + 1}
                      </span>

                      {isChosen && (
                        <span className="absolute top-2 right-2 px-2 py-0.5 rounded-sm bg-terracotta text-espresso font-mono text-[10px] font-bold inline-flex items-center gap-1">
                          <Check size={11} aria-hidden="true" />
                          SAVED
                        </span>
                      )}
                    </div>

                    <div className="p-3 flex flex-col gap-1 flex-1 min-w-0">
                      <h2 className="text-sm font-bold text-cream leading-snug line-clamp-2">
                        {item.title}
                      </h2>
                      <p className="text-[11px] text-sand truncate">{item.subtitle}</p>

                      {showPercentages && (
                        <div className="mt-auto pt-2 flex flex-col gap-1">
                          <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                            <span className={isChosen ? 'text-terracotta-warm font-bold' : 'text-sand'}>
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

                  {item.trackId && (
                    <footer className="px-3 pb-3 pt-0.5">
                      <button
                        type="button"
                        onClick={() => void handleTogglePreview(item)}
                        className={`w-full py-1.5 px-2.5 rounded-sm border font-mono text-[11px] uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                          isPlayingThis
                            ? 'bg-terracotta border-terracotta text-espresso font-bold'
                            : 'bg-espresso hover:bg-umber border-brass-taupe text-ochre'
                        }`}
                      >
                        {isPlayingThis ? (
                          <Pause size={12} aria-hidden="true" />
                        ) : (
                          <Play size={12} aria-hidden="true" />
                        )}
                        <span>
                          {isLoadingAudioThis
                            ? 'Loading...'
                            : isPlayingThis
                              ? 'Stop Preview'
                              : 'Play 15s'}
                        </span>
                      </button>
                    </footer>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* SUMMARY STAGE */}
      {!loading && !loadError && stage === 'summary' && (
        <div className="flex flex-col gap-5">
          <div className="rounded-sm bg-mahogany border border-bronze p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-ochre">
                Timeline Complete
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-normal text-cream">
                Your {savedOrderedList.length} Saved Picks
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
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

      {/* DEATHMATCH KNOCKOUT STAGE */}
      {!loading && !loadError && stage === 'deathmatch' && currentMatch && currentMatch.right && (
        <div className="flex flex-col gap-5 max-w-4xl mx-auto w-full">
          <div className="rounded-sm bg-mahogany border border-bronze p-5 text-center">
            <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-ochre inline-flex items-center gap-1.5">
              <Swords size={13} aria-hidden="true" />
              <span>Deathmatch Bracket · {currentMatch.roundLabel}</span>
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-normal text-cream mt-1">
              Which One Survives?
            </h2>
            <p className="text-xs text-sand font-mono mt-1">
              Matchup {dmMatchIdx + 1} of {dmMatches.length}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-stretch">
            {[currentMatch.left, currentMatch.right].map((side) => {
              const hasBrokenImg = Boolean(failedImages[side.id]);
              return (
                <article
                  key={side.id}
                  className="rounded-sm bg-mahogany border border-brass-taupe hover:border-terracotta transition-colors flex flex-col justify-between"
                >
                  <button
                    type="button"
                    onClick={() => handlePickDeathmatchWinner(side)}
                    className="w-full text-left flex flex-col flex-1 cursor-pointer group"
                  >
                    <div
                      className={`w-full bg-espresso border-b border-brass-taupe relative overflow-clip ${
                        activeDeck.aspect === 'square' ? 'aspect-square max-h-80' : 'aspect-[3/4] max-h-96'
                      }`}
                    >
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
                    </div>
                    <div className="p-4 flex flex-col gap-1">
                      <h3 className="font-display text-xl text-cream">{side.title}</h3>
                      <p className="text-xs text-sand">{side.subtitle}</p>
                      <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-mono uppercase text-terracotta-warm font-bold">
                        Save Champion <ArrowRight size={13} aria-hidden="true" />
                      </span>
                    </div>
                  </button>

                  {side.trackId && (
                    <footer className="px-4 pb-4">
                      <button
                        type="button"
                        onClick={() => void handleTogglePreview(side)}
                        className="w-full py-2 rounded-sm bg-espresso hover:bg-umber border border-brass-taupe text-xs font-mono uppercase text-ochre inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {playingTrackId === side.trackId ? (
                          <Pause size={13} aria-hidden="true" />
                        ) : (
                          <Play size={13} aria-hidden="true" />
                        )}
                        <span>
                          {playingTrackId === side.trackId ? 'Stop Preview' : 'Play 15s Preview'}
                        </span>
                      </button>
                    </footer>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* CHAMPION STAGE */}
      {!loading && !loadError && stage === 'champion' && champion && (
        <div className="max-w-xl mx-auto w-full rounded-sm bg-mahogany border border-terracotta p-6 text-center flex flex-col items-center gap-4">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.16em] text-ochre">
            <Trophy size={16} aria-hidden="true" />
            <span>Ultimate Survivor</span>
          </div>

          {champion.imageUrl && !failedImages[champion.id] && (
            <img
              src={champion.imageUrl}
              alt={champion.title}
              className={`w-48 rounded-sm border border-ochre object-cover ${
                activeDeck.aspect === 'square' ? 'aspect-square' : 'aspect-[3/4]'
              }`}
            />
          )}

          <div>
            <span className="px-2.5 py-0.5 rounded-sm bg-espresso border border-bronze font-mono text-xs font-bold text-ochre">
              {champion.year}
            </span>
            <h2 className="font-display text-3xl font-normal text-cream mt-2">
              {champion.title}
            </h2>
            <p className="text-sm text-sand mt-1">{champion.subtitle}</p>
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
              onClick={handleRestartDeck}
              className="px-5 py-2.5 rounded-sm bg-terracotta hover:bg-terracotta-warm text-espresso text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer analog-btn"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Play Again</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

