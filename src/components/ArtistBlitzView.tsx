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
    <div className="w-full max-w-[960px] mx-auto flex flex-col gap-5">
      {/* Header */}
      <div className="border border-brass-taupe bg-mahogany p-5 flex flex-wrap items-center justify-between gap-3">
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
              <Mic2 size={22} className="text-ochre" aria-hidden="true" />
              <span>Artist Blitz</span>
            </h1>
            <p className="font-mono text-[11px] uppercase tracking-wider text-clay mt-0.5 tabular-nums">
              {packSummary} / Round {Math.min(roundIdx + 1, TOTAL_BLITZ_ROUNDS)} of {TOTAL_BLITZ_ROUNDS}
            </p>
          </div>
        </div>

        <div className="px-3.5 py-2 bg-espresso border border-brass-taupe font-mono text-xs text-cream flex items-center gap-3 tabular-nums">
          <span>
            <span className="text-clay">SCORE </span>
            <strong>{score}</strong>
          </span>
          <span className="text-terracotta inline-flex items-center gap-1">
            <Flame size={12} aria-hidden="true" />
            {streak}
          </span>
          <span className="text-ochre inline-flex items-center gap-1">
            <Trophy size={12} aria-hidden="true" />
            <strong>{bestScore}</strong>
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

      {phase === 'finished' ? (
        <section className="border border-ochre bg-mahogany p-7 sm:p-9 flex flex-col items-center text-center gap-4">
          <Trophy size={34} className="text-ochre" aria-hidden="true" />
          <div>
            <p className="text-xs font-mono uppercase tracking-[0.14em] text-ochre">
              8-Round Blitz Complete
            </p>
            <h2 className="font-display text-3xl font-semibold text-cream mt-1 tabular-nums">
              {score} Points
            </h2>
            <p className="text-sm text-sand mt-1">
              {correctCount} of {TOTAL_BLITZ_ROUNDS} Artists matched (Best: {bestScore})
            </p>
          </div>
          <button
            type="button"
            onClick={() => startFreshSprint(pool)}
            className="analog-btn px-6 py-3 bg-terracotta hover:bg-terracotta-warm border border-terracotta font-mono text-xs font-bold uppercase tracking-wider text-cream inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>Play Another Blitz</span>
          </button>
        </section>
      ) : (
        <section className="border border-brass-taupe bg-mahogany p-5 sm:p-6 flex flex-col gap-5">
          {phase === 'error' ? (
            <div className="flex items-center justify-between gap-3 text-xs text-rust font-mono">
              <span>{loadError ?? 'Failed to load track preview.'}</span>
              <button
                type="button"
                onClick={handleAdvanceRound}
                className="analog-btn px-4 py-2 bg-espresso border border-bronze text-cream uppercase cursor-pointer"
              >
                Skip Track
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 bg-espresso border border-brass-taupe p-4">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    disabled={phase === 'loading' || !audioBuffer}
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Pause snippet' : 'Play artist snippet'}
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
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-ochre">
                      {unlockedLongClip ? '7s Preview (150 pts)' : '3s Quick Snippet (250 pts)'}
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-semibold text-cream mt-0.5">
                      Who sang or released this track?
                    </h2>
                  </div>
                </div>

                {phase === 'playing' && !unlockedLongClip && audioBuffer && (
                  <button
                    type="button"
                    onClick={handleUnlock7s}
                    className="analog-btn px-3.5 py-2 bg-umber hover:bg-brass-taupe border border-bronze text-cream font-mono text-xs uppercase cursor-pointer"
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
                    'bg-espresso border-brass-taupe text-cream hover:border-ochre hover:bg-umber cursor-pointer';
                  if (revealed) {
                    if (opt.isCorrect) {
                      tone = 'bg-sage/20 border-sage text-cream';
                    } else if (isPicked) {
                      tone = 'bg-rust/20 border-rust text-cream';
                    } else {
                      tone = 'bg-espresso/50 border-brass-taupe text-clay';
                    }
                  }
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      disabled={revealed || phase === 'loading'}
                      onClick={() => handleChooseArtist(idx)}
                      className={`analog-btn min-h-[56px] px-4 py-3 border text-left font-semibold text-sm flex items-center justify-between gap-2 transition ${tone}`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {revealed && opt.isCorrect && (
                        <Check size={16} className="text-sage shrink-0" aria-hidden="true" />
                      )}
                      {revealed && isPicked && !opt.isCorrect && (
                        <X size={16} className="text-rust shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>

              {phase === 'revealed' && currentTrack && (
                <div className="bg-espresso border border-bronze p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {(resolvedPreview?.artworkUrl || currentTrack.artworkUrl) && (
                      <img
                        src={resolvedPreview?.artworkUrl || currentTrack.artworkUrl}
                        alt=""
                        className="w-12 h-12 object-cover border border-brass-taupe shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-cream truncate">
                        {currentTrack.title}
                      </h3>
                      <p className="text-xs text-sand truncate">
                        {currentTrack.artistName}
                        {currentTrack.albumName ? ` (${currentTrack.albumName})` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {resolvedPreview?.appleMusicUrl && (
                      <a
                        href={resolvedPreview.appleMusicUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="analog-btn px-3 py-2 bg-mahogany hover:bg-umber border border-bronze font-mono text-xs uppercase text-cream inline-flex items-center gap-1"
                      >
                        <span>Apple Music</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleAdvanceRound}
                      className="analog-btn px-5 py-2.5 bg-terracotta hover:bg-terracotta-warm border border-terracotta font-mono text-xs font-bold uppercase tracking-wider text-cream inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{roundIdx + 1 >= TOTAL_BLITZ_ROUNDS ? 'See Results' : 'Next Song'}</span>
                      <ArrowRight size={14} aria-hidden="true" />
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

