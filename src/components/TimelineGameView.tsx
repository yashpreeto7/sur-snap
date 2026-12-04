import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { CATEGORIES } from '../data/categories';
import { loadBuiltinPacksForIds } from '../data/catalogClient';
import type { AudioEngine } from '../services/audioEngine';
import { resolveTrackPreview } from '../services/itunes';
import { soundCues } from '../services/soundCues';
import { formatPackSelectionName, normalizePackIds, togglePackInSelection } from '../utils/packSelection';
import {
  describeTimelineSlotLabel,
  evaluateTimelinePlacement,
  getTimelineEligibleTracks,
  sortTimelineCards,
  type TimelinePlacementResult,
  type TimelineTrack,
} from '../utils/timelineEngine';

interface TimelineGameViewProps {
  audioEngine: AudioEngine;
  onBackHome: () => void;
}

const TIMELINE_BEST_KEY = 'sursnap_timeline_best_v1';
const TIMELINE_DURATIONS = [5, 15, 30] as const;

function pickRandomTrack(
  pool: readonly TimelineTrack[],
  usedIds: Set<number>,
): TimelineTrack | null {
  const unused = pool.filter((t) => !usedIds.has(t.id));
  const source = unused.length > 0 ? unused : pool;
  if (source.length === 0) return null;
  return source[Math.floor(Math.random() * source.length)];
}

export function TimelineGameView({ audioEngine, onBackHome }: TimelineGameViewProps) {
  const [packIds, setPackIds] = useState<string[]>(['all-india']);
  const [pool, setPool] = useState<TimelineTrack[]>([]);
  const [timelineCards, setTimelineCards] = useState<TimelineTrack[]>([]);
  const [mysteryTrack, setMysteryTrack] = useState<TimelineTrack | null>(null);
  const [usedIds, setUsedIds] = useState<Set<number>>(() => new Set());
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [phase, setPhase] = useState<'loading' | 'playing' | 'revealed' | 'gameover' | 'error'>(
    'loading',
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [clipStep, setClipStep] = useState(0);
  const [lives, setLives] = useState(3);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(TIMELINE_BEST_KEY) ?? '0');
      return Number.isFinite(saved) ? saved : 0;
    } catch {
      return 0;
    }
  });
  const [lastResult, setLastResult] = useState<TimelinePlacementResult | null>(null);

  const retryCountRef = useRef(0);

  const startFreshRun = useCallback((eligiblePool: TimelineTrack[]) => {
    audioEngine.stop();
    setIsPlaying(false);
    setPool(eligiblePool);

    if (eligiblePool.length < 2) {
      setTimelineCards([]);
      setMysteryTrack(null);
      setPhase('error');
      setLoadError('Not enough dated tracks in this selection.');
      return;
    }

    const used = new Set<number>();
    const anchor = pickRandomTrack(eligiblePool, used);
    if (!anchor) return;
    used.add(anchor.id);

    const nextMystery = pickRandomTrack(eligiblePool, used);
    if (!nextMystery) return;
    used.add(nextMystery.id);

    retryCountRef.current = 0;
    setTimelineCards([anchor]);
    setMysteryTrack(nextMystery);
    setUsedIds(used);
    setAudioBuffer(null);
    setLastResult(null);
    setLoadError(null);
    setLives(3);
    setScore(0);
    setStreak(0);
    setClipStep(0);
    setPhase('loading');
  }, [audioEngine]);

  // Load selected category pack tracks cleanly
  useEffect(() => {
    let cancelled = false;
    void loadBuiltinPacksForIds(packIds).then((tracks) => {
      if (cancelled) return;
      const eligible = getTimelineEligibleTracks(tracks);
      startFreshRun(eligible);
    });
    return () => {
      cancelled = true;
    };
  }, [packIds, startFreshRun]);

  // Fetch audio preview for the active mysteryTrack
  useEffect(() => {
    if (!mysteryTrack || phase === 'gameover') return;
    const trackSnapshot = mysteryTrack;
    const controller = new AbortController();
    audioEngine.stop();

    async function fetchPreview() {
      try {
        const resolved = await resolveTrackPreview(
          trackSnapshot.id,
          `${trackSnapshot.title} ${trackSnapshot.artistName}`,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        const buf = await audioEngine.loadBuffer(resolved.previewUrl, controller.signal);
        if (controller.signal.aborted) return;

        retryCountRef.current = 0;
        setAudioBuffer(buf);
        setLoadError(null);
        setPhase((prev) => (prev === 'revealed' || prev === 'gameover' ? prev : 'playing'));
      } catch (err) {
        if (controller.signal.aborted) return;
        if (retryCountRef.current < 3 && pool.length > 2) {
          retryCountRef.current += 1;
          const nextUsed = new Set(usedIds);
          nextUsed.add(trackSnapshot.id);
          const fallback = pickRandomTrack(pool, nextUsed);
          if (fallback) {
            nextUsed.add(fallback.id);
            setUsedIds(nextUsed);
            setMysteryTrack(fallback);
            return;
          }
        }
        setLoadError(err instanceof Error ? err.message : 'Unable to load preview.');
        setPhase('error');
      }
    }

    void fetchPreview();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mysteryTrack]);

  useEffect(() => {
    return () => audioEngine.stop();
  }, [audioEngine]);

  const handleTogglePlay = (targetStep = clipStep) => {
    if (!audioBuffer) return;
    if (isPlaying) {
      audioEngine.stop();
      setIsPlaying(false);
      return;
    }
    const dur =
      phase === 'revealed' || phase === 'gameover'
        ? 30
        : TIMELINE_DURATIONS[targetStep] ?? 15;
    setIsPlaying(true);
    void audioEngine
      .playSnippet(
        audioBuffer,
        dur,
        () => {},
        () => setIsPlaying(false),
        0,
      )
      .catch(() => setIsPlaying(false));
  };

  const handlePlaceAtSlot = (slotIdx: number) => {
    if (phase !== 'playing' || !mysteryTrack) return;
    audioEngine.stop();
    setIsPlaying(false);

    const res = evaluateTimelinePlacement(timelineCards, mysteryTrack, slotIdx);
    setLastResult(res);

    if (res.correct) {
      soundCues.play('solve');
      const nextStreak = streak + 1;
      const gained = 100 + streak * 25;
      const nextScore = score + gained;
      setTimelineCards(res.nextTimeline);
      setStreak(nextStreak);
      setScore(nextScore);
      if (nextScore > bestScore) {
        setBestScore(nextScore);
        try {
          localStorage.setItem(TIMELINE_BEST_KEY, String(nextScore));
        } catch {
          // Ignore storage error
        }
      }
      setPhase('revealed');
    } else {
      soundCues.play('miss');
      const nextLives = Math.max(0, lives - 1);
      setLives(nextLives);
      setStreak(0);
      setPhase(nextLives === 0 ? 'gameover' : 'revealed');
    }
  };

  const handleNextTrack = () => {
    const nextUsed = new Set(usedIds);
    const nextTrack = pickRandomTrack(pool, nextUsed);
    if (!nextTrack) return;
    nextUsed.add(nextTrack.id);
    audioEngine.stop();
    setIsPlaying(false);
    setUsedIds(nextUsed);
    setAudioBuffer(null);
    setLastResult(null);
    setClipStep(0);
    setPhase('loading');
    setMysteryTrack(nextTrack);
  };

  const sortedTimeline = useMemo(() => sortTimelineCards(timelineCards), [timelineCards]);
  const packSummary = formatPackSelectionName(packIds, CATEGORIES);

  return (
    <div className="w-full max-w-[1080px] mx-auto flex flex-col gap-5">
      {/* Header Strip */}
      <div className="border border-brass-taupe bg-mahogany p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="analog-btn px-3 py-1.5 bg-espresso hover:bg-umber border border-brass-taupe hover:border-ochre font-mono text-xs uppercase text-sand hover:text-cream inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Home</span>
          </button>
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-cream flex items-center gap-2">
              <CalendarClock size={22} className="text-terracotta" aria-hidden="true" />
              <span>Song Timeline</span>
            </h1>
            <p className="font-mono text-[11px] uppercase tracking-wider text-clay mt-0.5">
              {packSummary} / {pool.length.toLocaleString()} dated songs
            </p>
          </div>
        </div>

        {/* Lives, Score & Best */}
        <div className="flex items-center gap-2.5 flex-wrap font-mono tabular-nums">
          <div
            className="px-3 py-2 bg-espresso border border-brass-taupe flex items-center gap-1.5"
            aria-label={`${lives} of 3 lives left`}
          >
            {[0, 1, 2].map((i) => (
              <Heart
                key={i}
                size={15}
                className={i < lives ? 'text-rust fill-rust' : 'text-brass-taupe'}
                aria-hidden="true"
              />
            ))}
          </div>

          <div className="px-3.5 py-2 bg-espresso border border-brass-taupe text-xs text-cream flex items-center gap-3">
            <span>
              <span className="text-clay">SCORE </span>
              <strong>{score}</strong>
            </span>
            <span className="text-terracotta">STREAK {streak}</span>
            <span className="text-ochre inline-flex items-center gap-1">
              <Trophy size={12} aria-hidden="true" />
              <strong>{bestScore}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Pack Mix Filter Row */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter timeline packs">
        {CATEGORIES.map((cat) => {
          const active = normalizePackIds(packIds).includes(cat.id);
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={active}
              onClick={() => setPackIds((prev) => togglePackInSelection(prev, cat.id))}
              className={`analog-btn px-3 py-1.5 border font-mono text-[11px] uppercase tracking-wider transition cursor-pointer ${
                active
                  ? 'bg-umber border-ochre text-ochre font-semibold'
                  : 'bg-mahogany border-brass-taupe text-sand hover:text-cream hover:border-bronze'
              }`}
            >
              {cat.name}
            </button>
          );
        })}
      </div>

      {/* Mystery Card Audio Deck */}
      <section className="border border-brass-taupe bg-mahogany p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        {phase === 'error' ? (
          <div className="flex items-center justify-between gap-3 w-full text-xs text-rust font-mono">
            <span>{loadError ?? 'Failed to load audio preview.'}</span>
            <button
              type="button"
              onClick={handleNextTrack}
              className="analog-btn px-3.5 py-2 bg-espresso border border-bronze text-cream uppercase cursor-pointer"
            >
              Skip Song
            </button>
          </div>
        ) : phase === 'gameover' ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-rust font-semibold">
                OUT OF LIVES
              </div>
              <h2 className="font-display text-2xl font-semibold text-cream mt-0.5 tabular-nums">
                Final Timeline: {sortedTimeline.length} Cards ({score} pts)
              </h2>
              {mysteryTrack && (
                <p className="text-xs sm:text-sm text-sand mt-1">
                  Last song was <strong className="text-cream">{mysteryTrack.title}</strong> ({mysteryTrack.releaseYear}) by {mysteryTrack.artistName}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => startFreshRun(pool)}
              className="analog-btn px-5 py-2.5 bg-terracotta hover:bg-terracotta-warm border border-terracotta font-mono text-xs font-bold uppercase tracking-wider text-cream inline-flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Play New Timeline</span>
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-4 min-w-0">
              <button
                type="button"
                disabled={phase === 'loading' || !audioBuffer}
                onClick={() => handleTogglePlay()}
                aria-label={isPlaying ? 'Pause mystery song' : 'Play mystery song'}
                className="analog-btn w-14 h-14 rounded-full bg-terracotta hover:bg-terracotta-warm border border-cream/75 flex items-center justify-center text-cream shrink-0 cursor-pointer disabled:opacity-50"
              >
                {phase === 'loading' ? (
                  <span className="w-5 h-5 rounded-full border-2 border-cream/30 border-t-cream animate-spin" />
                ) : isPlaying ? (
                  <Pause size={20} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play size={20} fill="currentColor" className="ml-0.5" aria-hidden="true" />
                )}
              </button>

              <div className="min-w-0">
                {phase === 'revealed' && mysteryTrack && lastResult ? (
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono font-bold uppercase border ${
                          lastResult.correct
                            ? 'bg-sage/20 border-sage text-sage'
                            : 'bg-rust/20 border-rust text-rust'
                        }`}
                      >
                        {lastResult.correct ? (
                          <Check size={11} aria-hidden="true" />
                        ) : (
                          <X size={11} aria-hidden="true" />
                        )}
                        <span>{lastResult.correct ? 'Correct Year' : 'Missed Spot'}</span>
                      </span>
                      <span className="font-mono text-sm font-bold text-ochre tabular-nums">
                        {lastResult.actualYear}
                      </span>
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-semibold text-cream truncate mt-1">
                      {mysteryTrack.title}
                    </h2>
                    <p className="text-xs text-sand truncate">
                      {mysteryTrack.artistName} ({mysteryTrack.albumName})
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-ochre flex items-center gap-1.5">
                      <Sparkles size={12} aria-hidden="true" />
                      <span>Mystery Reel: Release Year Hidden</span>
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-semibold text-cream mt-0.5">
                      {phase === 'loading'
                        ? 'Loading audio preview...'
                        : 'Listen and slot this song on the timeline'}
                    </h2>
                    <div className="flex items-center gap-1.5 mt-2">
                      {TIMELINE_DURATIONS.map((sec, idx) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => {
                            setClipStep(idx);
                            if (isPlaying) {
                              audioEngine.stop();
                              setIsPlaying(false);
                            }
                          }}
                          className={`px-2.5 py-0.5 font-mono text-[10px] font-bold border transition cursor-pointer ${
                            clipStep === idx
                              ? 'bg-umber border-terracotta text-cream'
                              : 'bg-espresso border-brass-taupe text-sand hover:text-cream'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {phase === 'revealed' && (
              <button
                type="button"
                onClick={handleNextTrack}
                className="analog-btn px-5 py-2.5 bg-terracotta hover:bg-terracotta-warm border border-terracotta font-mono text-xs font-bold uppercase tracking-wider text-cream shrink-0 cursor-pointer"
              >
                Next Song &rarr;
              </button>
            )}
          </>
        )}
      </section>

      {/* Interactive Chronological Timeline */}
      <section aria-label="Your Song Timeline" className="border border-brass-taupe bg-mahogany p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between pb-2 border-b border-brass-taupe">
          <h2 className="text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-sand">
            CHRONOLOGICAL TIMELINE ({sortedTimeline.length} card{sortedTimeline.length === 1 ? '' : 's'}, Earliest to Latest)
          </h2>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={phase !== 'playing'}
            onClick={() => handlePlaceAtSlot(0)}
            className={`analog-btn w-full py-2.5 px-4 border text-xs font-mono uppercase tracking-wider transition flex items-center justify-center gap-2 ${
              phase === 'playing'
                ? 'bg-espresso hover:bg-umber border-dashed border-terracotta text-cream cursor-pointer'
                : lastResult && lastResult.correctSlotIndex === 0
                  ? 'bg-sage/20 border-sage text-sage font-bold'
                  : 'bg-espresso/50 border-brass-taupe text-clay cursor-default'
            }`}
          >
            <span>+ Place {describeTimelineSlotLabel(sortedTimeline, 0)}</span>
          </button>

          {sortedTimeline.map((card, idx) => {
            const slotAfter = idx + 1;
            const isCorrectMissedSlot =
              lastResult && !lastResult.correct && lastResult.correctSlotIndex === slotAfter;
            return (
              <div key={`${card.id}-${idx}`} className="flex flex-col gap-2">
                <article className="bg-espresso border border-brass-taupe px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {card.artworkUrl && (
                      <img
                        src={card.artworkUrl}
                        alt=""
                        className="w-11 h-11 object-cover border border-bronze shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-cream truncate">{card.title}</h3>
                      <p className="text-xs text-sand truncate">
                        {card.artistName}
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 bg-mahogany border border-ochre font-mono text-sm font-bold text-ochre shrink-0 tabular-nums">
                    {card.releaseYear}
                  </span>
                </article>

                <button
                  type="button"
                  disabled={phase !== 'playing'}
                  onClick={() => handlePlaceAtSlot(slotAfter)}
                  className={`analog-btn w-full py-2.5 px-4 border text-xs font-mono uppercase tracking-wider transition flex items-center justify-center gap-2 ${
                    phase === 'playing'
                      ? 'bg-espresso hover:bg-umber border-dashed border-terracotta text-cream cursor-pointer'
                      : isCorrectMissedSlot
                        ? 'bg-ochre/20 border-ochre text-ochre font-bold'
                        : 'bg-espresso/50 border-brass-taupe text-clay cursor-default'
                  }`}
                >
                  <span>+ Place {describeTimelineSlotLabel(sortedTimeline, slotAfter)}</span>
                  {isCorrectMissedSlot && mysteryTrack && (
                    <span className="text-[11px] font-sans normal-case">
                      ({mysteryTrack.title}, {mysteryTrack.releaseYear} belonged here)
                    </span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
