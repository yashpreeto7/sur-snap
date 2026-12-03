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
    <div className="w-full max-w-[1080px] mx-auto py-2 flex flex-col gap-5">
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Home</span>
          </button>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
              <CalendarClock size={20} className="text-amber-300" aria-hidden="true" />
              <span>Song Timeline</span>
            </h1>
            <p className="text-xs text-slate-400">
              {packSummary} · {pool.length.toLocaleString()} dated songs
            </p>
          </div>
        </div>

        {/* Lives, Score & Best */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div
            className="px-3 py-1.5 rounded-xl bg-[#131722] border border-white/[0.08] flex items-center gap-1.5"
            aria-label={`${lives} of 3 lives left`}
          >
            {[0, 1, 2].map((i) => (
              <Heart
                key={i}
                size={15}
                className={i < lives ? 'text-rose-400 fill-rose-400' : 'text-slate-600'}
                aria-hidden="true"
              />
            ))}
          </div>

          <div className="px-3.5 py-1.5 rounded-xl bg-[#131722] border border-white/[0.08] font-mono text-xs font-bold text-white flex items-center gap-3">
            <span>
              <span className="text-slate-400 font-normal">Score </span>
              {score}
            </span>
            <span className="text-amber-300">Streak {streak}</span>
            <span className="text-cyanNeon-300 inline-flex items-center gap-1">
              <Trophy size={12} aria-hidden="true" />
              {bestScore}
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
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                active
                  ? 'bg-amber-400/20 border-amber-400/55 text-amber-100'
                  : 'bg-[#0E121C] border-white/[0.08] text-slate-400 hover:text-white'
              }`}
            >
              {cat.name}
            </button>
          );
        })}
      </div>

      {/* Mystery Card Audio Deck */}
      <section className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.08] p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xl">
        {phase === 'error' ? (
          <div className="flex items-center justify-between gap-3 w-full text-xs text-rose-300">
            <span>{loadError ?? 'Failed to load audio preview.'}</span>
            <button
              type="button"
              onClick={handleNextTrack}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold cursor-pointer"
            >
              Skip Song
            </button>
          </div>
        ) : phase === 'gameover' ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full">
            <div>
              <div className="text-xs font-mono uppercase tracking-[0.14em] text-rose-300">
                Out of Lives!
              </div>
              <h2 className="font-display text-xl font-bold text-white mt-0.5">
                Final Timeline: {sortedTimeline.length} Cards · {score} Points
              </h2>
              {mysteryTrack && (
                <p className="text-xs text-slate-300 mt-1">
                  Last song was <strong className="text-white">{mysteryTrack.title}</strong> ({mysteryTrack.releaseYear}) by {mysteryTrack.artistName}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => startFreshRun(pool)}
              className="px-5 py-3 rounded-xl tactile-play-btn text-xs sm:text-sm font-bold text-[#041318] inline-flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <RotateCcw size={15} aria-hidden="true" />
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
                className="w-14 h-14 rounded-full tactile-play-btn flex items-center justify-center text-[#041318] shrink-0 cursor-pointer disabled:opacity-50"
              >
                {phase === 'loading' ? (
                  <span className="w-5 h-5 rounded-full border-2 border-[#041318]/30 border-t-[#041318] animate-spin" />
                ) : isPlaying ? (
                  <Pause size={22} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play size={22} fill="currentColor" className="ml-0.5" aria-hidden="true" />
                )}
              </button>

              <div className="min-w-0">
                {phase === 'revealed' && mysteryTrack && lastResult ? (
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase border ${
                          lastResult.correct
                            ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                            : 'bg-rose-500/15 border-rose-400/45 text-rose-300'
                        }`}
                      >
                        {lastResult.correct ? (
                          <Check size={11} aria-hidden="true" />
                        ) : (
                          <X size={11} aria-hidden="true" />
                        )}
                        <span>{lastResult.correct ? 'Correct Year!' : 'Missed Spot'}</span>
                      </span>
                      <span className="font-mono text-sm font-bold text-amber-300">
                        {lastResult.actualYear}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-bold text-white truncate mt-1">
                      {mysteryTrack.title}
                    </h2>
                    <p className="text-xs text-slate-400 truncate">
                      {mysteryTrack.artistName} · {mysteryTrack.albumName}
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-amber-300 flex items-center gap-1.5">
                      <Sparkles size={12} aria-hidden="true" />
                      <span>Mystery Card · Release Year Hidden</span>
                    </div>
                    <h2 className="font-display text-base sm:text-lg font-bold text-white mt-0.5">
                      {phase === 'loading'
                        ? 'Loading audio preview...'
                        : 'Listen and pick where this song sits on your timeline'}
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
                          className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold border transition cursor-pointer ${
                            clipStep === idx
                              ? 'bg-cyanNeon-500/20 border-cyanNeon-400/50 text-cyanNeon-200'
                              : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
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
                className="px-5 py-3 rounded-xl tactile-play-btn text-xs sm:text-sm font-bold text-[#041318] shrink-0 cursor-pointer"
              >
                Next Song
              </button>
            )}
          </>
        )}
      </section>

      {/* Interactive Chronological Timeline */}
      <section aria-label="Your Song Timeline" className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-mono font-bold uppercase tracking-[0.14em] text-slate-400">
            Chronological Timeline ({sortedTimeline.length} card{sortedTimeline.length === 1 ? '' : 's'} · Earliest → Latest)
          </h2>
        </div>

        <div className="flex flex-col gap-2">
          {/* Slot 0 + Alternating Card -> Slot i */}
          <button
            type="button"
            disabled={phase !== 'playing'}
            onClick={() => handlePlaceAtSlot(0)}
            className={`w-full py-2.5 px-4 rounded-xl border text-xs font-mono font-bold transition flex items-center justify-center gap-2 ${
              phase === 'playing'
                ? 'bg-cyanNeon-500/[0.08] hover:bg-cyanNeon-500/[0.2] border-dashed border-cyanNeon-400/45 text-cyanNeon-200 cursor-pointer'
                : lastResult && lastResult.correctSlotIndex === 0
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                  : 'bg-white/[0.02] border-white/[0.05] text-slate-600 cursor-default'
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
                <article className="rounded-xl bg-[#0D111A] border border-white/[0.08] px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {card.artworkUrl && (
                      <img
                        src={card.artworkUrl}
                        alt=""
                        className="w-11 h-11 rounded-lg object-cover border border-white/10 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white truncate">{card.title}</h3>
                      <p className="text-xs text-slate-400 truncate">
                        {card.artistName}
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-lg bg-amber-400/15 border border-amber-400/40 font-mono text-sm font-extrabold text-amber-300 shrink-0">
                    {card.releaseYear}
                  </span>
                </article>

                <button
                  type="button"
                  disabled={phase !== 'playing'}
                  onClick={() => handlePlaceAtSlot(slotAfter)}
                  className={`w-full py-2.5 px-4 rounded-xl border text-xs font-mono font-bold transition flex items-center justify-center gap-2 ${
                    phase === 'playing'
                      ? 'bg-cyanNeon-500/[0.08] hover:bg-cyanNeon-500/[0.2] border-dashed border-cyanNeon-400/45 text-cyanNeon-200 cursor-pointer'
                      : isCorrectMissedSlot
                        ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                        : 'bg-white/[0.02] border-white/[0.05] text-slate-600 cursor-default'
                  }`}
                >
                  <span>+ Place {describeTimelineSlotLabel(sortedTimeline, slotAfter)}</span>
                  {isCorrectMissedSlot && mysteryTrack && (
                    <span className="text-[11px] font-sans">
                      ← {mysteryTrack.title} ({mysteryTrack.releaseYear}) belonged here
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
