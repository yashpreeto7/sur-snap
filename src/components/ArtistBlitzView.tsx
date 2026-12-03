import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Flame,
  Mic2,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import { CATEGORIES } from '../data/categories';
import { loadBuiltinPacksForIds } from '../data/catalogClient';
import type { AudioEngine } from '../services/audioEngine';
import { resolveTrackPreview, type ResolvedTrackPreview } from '../services/itunes';
import { soundCues } from '../services/soundCues';
import type { CatalogTrack } from '../types/game';
import { buildArtistChoices, type ArtistChoiceOption } from '../utils/artistQuizEngine';
import {
  formatPackSelectionName,
  normalizePackIds,
  togglePackInSelection,
} from '../utils/packSelection';

interface ArtistBlitzViewProps {
  audioEngine: AudioEngine;
  onBackHome: () => void;
}

const ARTIST_BEST_KEY = 'sursnap_artist_best_v1';
const TOTAL_BLITZ_ROUNDS = 8;

function drawUniqueTrack(
  pool: readonly CatalogTrack[],
  usedIds: Set<number>,
): CatalogTrack | null {
  const fresh = pool.filter((t) => !usedIds.has(t.id));
  const source = fresh.length > 0 ? fresh : pool;
  if (source.length === 0) return null;
  return source[Math.floor(Math.random() * source.length)];
}

export function ArtistBlitzView({ audioEngine, onBackHome }: ArtistBlitzViewProps) {
  const [packIds, setPackIds] = useState<string[]>(['all-india']);
  const [pool, setPool] = useState<CatalogTrack[]>([]);
  const [roundIdx, setRoundIdx] = useState(0);
  const [currentTrack, setCurrentTrack] = useState<CatalogTrack | null>(null);
  const [choices, setChoices] = useState<ArtistChoiceOption[]>([]);
  const [usedIds, setUsedIds] = useState<Set<number>>(() => new Set());
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [resolvedPreview, setResolvedPreview] = useState<ResolvedTrackPreview | null>(null);
  const [phase, setPhase] = useState<'loading' | 'playing' | 'revealed' | 'finished' | 'error'>(
    'loading',
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [unlockedLongClip, setUnlockedLongClip] = useState(false);
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(ARTIST_BEST_KEY) ?? '0');
      return Number.isFinite(saved) ? saved : 0;
    } catch {
      return 0;
    }
  });

  const retryCountRef = useRef(0);

  const startFreshSprint = useCallback(
    (sourcePool: CatalogTrack[]) => {
      audioEngine.stop();
      setIsPlaying(false);
      setPool(sourcePool);
      const first = drawUniqueTrack(sourcePool, new Set());
      if (!first) {
        setCurrentTrack(null);
        setPhase('error');
        setLoadError('No tracks available in that pack.');
        return;
      }

      retryCountRef.current = 0;
      setUsedIds(new Set([first.id]));
      setCurrentTrack(first);
      setChoices(buildArtistChoices(first, sourcePool, 4));
      setRoundIdx(0);
      setScore(0);
      setCorrectCount(0);
      setStreak(0);
      setUnlockedLongClip(false);
      setPickedIndex(null);
      setAudioBuffer(null);
      setResolvedPreview(null);
      setLoadError(null);
      setPhase('loading');
    },
    [audioEngine],
  );

  useEffect(() => {
    let cancelled = false;
    void loadBuiltinPacksForIds(packIds).then((tracks) => {
      if (!cancelled) {
        startFreshSprint(tracks);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [packIds, startFreshSprint]);

  useEffect(() => {
    if (!currentTrack || phase === 'finished') return;
    const trackSnapshot = currentTrack;
    const controller = new AbortController();
    audioEngine.stop();

    async function loadAudio() {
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
        setResolvedPreview(resolved);
        setAudioBuffer(buf);
        setLoadError(null);
        setPhase((prev) => (prev === 'revealed' || prev === 'finished' ? prev : 'playing'));
      } catch (err) {
        if (controller.signal.aborted) return;
        if (retryCountRef.current < 3 && pool.length > 2) {
          retryCountRef.current += 1;
          const nextUsed = new Set(usedIds);
          nextUsed.add(trackSnapshot.id);
          const fallback = drawUniqueTrack(pool, nextUsed);
          if (fallback) {
            nextUsed.add(fallback.id);
            setUsedIds(nextUsed);
            setCurrentTrack(fallback);
            setChoices(buildArtistChoices(fallback, pool, 4));
            return;
          }
        }
        setLoadError(err instanceof Error ? err.message : 'Unable to load preview.');
        setPhase('error');
      }
    }

    void loadAudio();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack]);

  useEffect(() => {
    return () => audioEngine.stop();
  }, [audioEngine]);

  const playClip = (durationSec: number) => {
    if (!audioBuffer) return;
    setIsPlaying(true);
    void audioEngine
      .playSnippet(
        audioBuffer,
        durationSec,
        () => {},
        () => setIsPlaying(false),
        0,
      )
      .catch(() => setIsPlaying(false));
  };

  const handleTogglePlay = () => {
    if (!audioBuffer) return;
    if (isPlaying) {
      audioEngine.stop();
      setIsPlaying(false);
      return;
    }
    playClip(phase === 'revealed' || phase === 'finished' ? 30 : unlockedLongClip ? 7 : 3);
  };

  const handleUnlock7s = () => {
    if (phase !== 'playing' || !audioBuffer) return;
    setUnlockedLongClip(true);
    playClip(7);
  };

  const handleChooseArtist = (choiceIdx: number) => {
    if (phase !== 'playing' || pickedIndex !== null) return;
    audioEngine.stop();
    setIsPlaying(false);
    setPickedIndex(choiceIdx);

    const opt = choices[choiceIdx];
    if (opt?.isCorrect) {
      soundCues.play('solve');
      const nextStreak = streak + 1;
      const base = unlockedLongClip ? 150 : 250;
      const nextScore = score + base + streak * 40;
      setScore(nextScore);
      setCorrectCount((c) => c + 1);
      setStreak(nextStreak);
      if (nextScore > bestScore) {
        setBestScore(nextScore);
        try {
          localStorage.setItem(ARTIST_BEST_KEY, String(nextScore));
        } catch {
          // Ignore storage error
        }
      }
    } else {
      soundCues.play('miss');
      setStreak(0);
    }

    setPhase('revealed');
  };

  const handleAdvanceRound = () => {
    if (roundIdx + 1 >= TOTAL_BLITZ_ROUNDS) {
      audioEngine.stop();
      setIsPlaying(false);
      setPhase('finished');
      return;
    }

    const nextUsed = new Set(usedIds);
    const nextTrack = drawUniqueTrack(pool, nextUsed);
    if (!nextTrack) return;
    nextUsed.add(nextTrack.id);

    audioEngine.stop();
    setIsPlaying(false);
    setUsedIds(nextUsed);
    setRoundIdx((r) => r + 1);
    setCurrentTrack(nextTrack);
    setChoices(buildArtistChoices(nextTrack, pool, 4));
    setUnlockedLongClip(false);
    setPickedIndex(null);
    setAudioBuffer(null);
    setResolvedPreview(null);
    setLoadError(null);
    setPhase('loading');
  };

  const packSummary = formatPackSelectionName(packIds, CATEGORIES);

  return (
    <div className="w-full max-w-[960px] mx-auto py-2 flex flex-col gap-5">
      {/* Header */}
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
              <Mic2 size={20} className="text-fuchsia-300" aria-hidden="true" />
              <span>Artist Blitz</span>
            </h1>
            <p className="text-xs text-slate-400">
              {packSummary} · Round {Math.min(roundIdx + 1, TOTAL_BLITZ_ROUNDS)} / {TOTAL_BLITZ_ROUNDS}
            </p>
          </div>
        </div>

        <div className="px-3.5 py-1.5 rounded-xl bg-[#131722] border border-white/[0.08] font-mono text-xs font-bold text-white flex items-center gap-3">
          <span>
            <span className="text-slate-400 font-normal">Score </span>
            {score}
          </span>
          <span className="text-fuchsia-300 inline-flex items-center gap-1">
            <Flame size={12} aria-hidden="true" />
            {streak}
          </span>
          <span className="text-cyanNeon-300 inline-flex items-center gap-1">
            <Trophy size={12} aria-hidden="true" />
            {bestScore}
          </span>
        </div>
      </div>

      {/* Pack Filter Chips */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter Artist Blitz packs">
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
                  ? 'bg-fuchsia-500/20 border-fuchsia-400/55 text-fuchsia-100'
                  : 'bg-[#0E121C] border-white/[0.08] text-slate-400 hover:text-white'
              }`}
            >
              {cat.name}
            </button>
          );
        })}
      </div>

      {phase === 'finished' ? (
        <section className="rounded-2xl bg-[#0E121C]/95 border border-fuchsia-400/35 p-6 sm:p-8 flex flex-col items-center text-center gap-4 shadow-xl">
          <Trophy size={36} className="text-amber-300" aria-hidden="true" />
          <div>
            <p className="text-xs font-mono uppercase tracking-[0.14em] text-fuchsia-300">
              8-Round Blitz Complete
            </p>
            <h2 className="font-display text-3xl font-extrabold text-white mt-1">
              {score} Points
            </h2>
            <p className="text-sm text-slate-300 mt-1">
              {correctCount} / {TOTAL_BLITZ_ROUNDS} Artists nailed · Best Score: {bestScore}
            </p>
          </div>
          <button
            type="button"
            onClick={() => startFreshSprint(pool)}
            className="px-6 py-3 rounded-xl tactile-play-btn text-sm font-bold text-[#041318] inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw size={16} aria-hidden="true" />
            <span>Play Another Blitz</span>
          </button>
        </section>
      ) : (
        <section className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.08] p-5 sm:p-6 flex flex-col gap-5 shadow-xl">
          {phase === 'error' ? (
            <div className="flex items-center justify-between gap-3 text-xs text-rose-300">
              <span>{loadError ?? 'Failed to load track preview.'}</span>
              <button
                type="button"
                onClick={handleAdvanceRound}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold cursor-pointer"
              >
                Skip Track
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#090B11] border border-white/[0.08] p-4">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    disabled={phase === 'loading' || !audioBuffer}
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Pause snippet' : 'Play artist snippet'}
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
                  <div>
                    <div className="text-xs font-mono uppercase tracking-[0.12em] text-fuchsia-300">
                      {unlockedLongClip ? '7s Preview (150 pts)' : '3s Quick Snippet (250 pts)'}
                    </div>
                    <h2 className="text-base sm:text-lg font-bold text-white mt-0.5">
                      Who sang / released this track?
                    </h2>
                  </div>
                </div>

                {phase === 'playing' && !unlockedLongClip && audioBuffer && (
                  <button
                    type="button"
                    onClick={handleUnlock7s}
                    className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    Hear 7s (-100 base)
                  </button>
                )}
              </div>

              {/* 4 Artist Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="group" aria-label="Artist choices">
                {choices.map((opt, idx) => {
                  const isPicked = pickedIndex === idx;
                  const revealed = phase === 'revealed';
                  let tone =
                    'bg-[#090B11] border-white/[0.1] text-white hover:border-fuchsia-400/50 hover:bg-fuchsia-500/10 cursor-pointer';
                  if (revealed) {
                    if (opt.isCorrect) {
                      tone = 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100';
                    } else if (isPicked) {
                      tone = 'bg-rose-500/20 border-rose-400/60 text-rose-100';
                    } else {
                      tone = 'bg-[#090B11] border-white/[0.06] text-slate-500';
                    }
                  }
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      disabled={revealed || phase === 'loading'}
                      onClick={() => handleChooseArtist(idx)}
                      className={`min-h-[56px] px-4 py-3 rounded-xl border text-left font-semibold text-sm flex items-center justify-between gap-2 transition ${tone}`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {revealed && opt.isCorrect && (
                        <Check size={16} className="text-emerald-300 shrink-0" aria-hidden="true" />
                      )}
                      {revealed && isPicked && !opt.isCorrect && (
                        <X size={16} className="text-rose-300 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>

              {phase === 'revealed' && currentTrack && (
                <div className="rounded-xl bg-[#111724] border border-white/[0.09] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {(resolvedPreview?.artworkUrl || currentTrack.artworkUrl) && (
                      <img
                        src={resolvedPreview?.artworkUrl || currentTrack.artworkUrl}
                        alt=""
                        className="w-12 h-12 rounded-xl object-cover border border-white/10 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white truncate">
                        {currentTrack.title}
                      </h3>
                      <p className="text-xs text-slate-300 truncate">
                        {currentTrack.artistName}
                        {currentTrack.albumName ? ` · ${currentTrack.albumName}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {resolvedPreview?.appleMusicUrl && (
                      <a
                        href={resolvedPreview.appleMusicUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1"
                      >
                        <span>Apple Music</span>
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleAdvanceRound}
                      className="px-5 py-2.5 rounded-xl tactile-play-btn text-xs sm:text-sm font-bold text-[#041318] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{roundIdx + 1 >= TOTAL_BLITZ_ROUNDS ? 'See Results' : 'Next Song'}</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

