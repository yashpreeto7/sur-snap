import { useEffect, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Globe2, RotateCcw, Scale, Trophy } from 'lucide-react';
import { loadLiveWorldScaleData } from '../../data/arcadeClient';
import {
  createInitialScalePair,
  filterScaleItems,
  formatMetricValue,
  pickNextScaleChallenger,
  resolveScaleGuess,
  type ScaleDeckId,
  type ScaleDuelItem,
  type ScalePair,
} from '../../utils/arcade/scaleDuelEngine';

export const SCALE_BEST_KEY = 'sursnap_scale_best_v1';

const DECK_OPTIONS: Array<{ id: ScaleDeckId; label: string }> = [
  { id: 'all', label: 'All Country Metrics' },
  { id: 'population', label: 'Population' },
  { id: 'area', label: 'Land Area (km²)' },
  { id: 'borders', label: 'Bordering Nations' },
];

function readSavedBest(): number {
  try {
    const raw = localStorage.getItem(SCALE_BEST_KEY);
    const val = raw ? Number(raw) : 0;
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  } catch {
    return 0;
  }
}

function saveBest(streak: number): void {
  try {
    localStorage.setItem(SCALE_BEST_KEY, String(streak));
  } catch {
    // Ignore storage failures
  }
}

interface ScaleDuelViewProps {
  onBackHome: () => void;
}

export function ScaleDuelView({ onBackHome }: ScaleDuelViewProps) {
  const [items, setItems] = useState<ScaleDuelItem[]>([]);
  const [countryCount, setCountryCount] = useState(0);
  const [apiSource, setApiSource] = useState('World Bank Open Data API');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [deck, setDeck] = useState<ScaleDeckId>('all');
  const [pair, setPair] = useState<ScalePair | null>(null);
  const [usedIds, setUsedIds] = useState<string[]>([]);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState<number>(() => readSavedBest());
  const [revealedChoice, setRevealedChoice] = useState<{
    choice: 'higher' | 'lower';
    correct: boolean;
    tie: boolean;
  } | null>(null);
  const [gameOver, setGameOver] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadLiveWorldScaleData()
      .then((dataset) => {
        if (cancelled) return;
        setItems(dataset.items);
        setCountryCount(dataset.countryCount);
        setApiSource(dataset.source);
        const initial = createInitialScalePair(dataset.items, 'all');
        setPair(initial);
        setUsedIds(initial ? [initial.anchor.id, initial.challenger.id] : []);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(
          err instanceof Error ? err.message : 'Could not load live country facts.',
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const resetDuel = (nextDeck: ScaleDeckId = deck) => {
    setDeck(nextDeck);
    const initial = createInitialScalePair(items, nextDeck);
    setPair(initial);
    setUsedIds(initial ? [initial.anchor.id, initial.challenger.id] : []);
    setStreak(0);
    setRevealedChoice(null);
    setGameOver(false);
  };

  const handleGuess = (choice: 'higher' | 'lower') => {
    if (!pair || revealedChoice !== null || gameOver) return;
    const outcome = resolveScaleGuess(pair.anchor, pair.challenger, choice);
    setRevealedChoice({ choice, correct: outcome.isCorrect, tie: outcome.isTie });

    if (outcome.isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      if (nextStreak > bestStreak) {
        setBestStreak(nextStreak);
        saveBest(nextStreak);
      }
    } else {
      setGameOver(true);
    }
  };

  const handleContinue = () => {
    if (!pair || gameOver) return;
    const pool = filterScaleItems(items, deck);
    const nextAnchor = pair.challenger;
    const nextChallenger = pickNextScaleChallenger(pool, nextAnchor, usedIds);
    if (!nextChallenger) {
      const fresh = createInitialScalePair(items, deck);
      setPair(fresh);
      setUsedIds(fresh ? [fresh.anchor.id, fresh.challenger.id] : []);
    } else {
      setPair({ anchor: nextAnchor, challenger: nextChallenger });
      setUsedIds((prev) => [...prev, nextChallenger.id]);
    }
    setRevealedChoice(null);
  };

  return (
    <section
      aria-label="Scale Duel Higher or Lower"
      className="w-full max-w-4xl mx-auto flex flex-col gap-5 py-1"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-slate-300 hover:text-white transition cursor-pointer"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Home</span>
        </button>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Metric filter">
          {DECK_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={deck === opt.id}
              onClick={() => resetDuel(opt.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                deck === opt.id
                  ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                  : 'bg-[#090B11] border-white/[0.09] text-slate-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Header Strip */}
      <div className="rounded-2xl bg-[#0B0E17] border border-amber-400/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-amber-300">
            <Scale size={13} aria-hidden="true" />
            <span>World Country Duels · Higher or Lower</span>
            {countryCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px]">
                <Globe2 size={11} aria-hidden="true" />
                <span>Live API · {countryCount} Countries</span>
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
            Scale Duel
          </h1>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Powered dynamically by {apiSource} ({items.length} comparable country cards)
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="px-3.5 py-2 rounded-xl bg-[#090B11] border border-white/[0.08] text-center">
            <div className="text-[10px] font-mono uppercase text-slate-400">Streak</div>
            <div className="font-mono text-sm font-bold text-amber-300">{streak}</div>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-[#090B11] border border-amber-400/25 text-center">
            <div className="text-[10px] font-mono uppercase text-amber-300">Best</div>
            <div className="font-mono text-sm font-bold text-white">{bestStreak}</div>
          </div>
        </div>
      </div>

      {loading && (
        <div className="rounded-2xl bg-[#090B11] border border-white/[0.08] p-12 text-center text-xs font-mono text-slate-400">
          Fetching live country statistics across 200+ nations...
        </div>
      )}

      {!loading && loadError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-400/40 p-6 text-sm text-rose-200 flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-semibold text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !loadError && pair && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Anchor Card */}
            <article className="rounded-2xl bg-[#0D111B] border border-white/[0.09] p-6 flex flex-col justify-between gap-4">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-slate-400">
                  Benchmark Country · {pair.anchor.deck.toUpperCase()}
                </span>
                <h2 className="font-display text-2xl font-bold text-white mt-1">
                  {pair.anchor.label}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">{pair.anchor.subtitle}</p>
              </div>
              <div className="pt-3 border-t border-white/[0.07]">
                <div className="text-[11px] font-mono uppercase text-slate-400">Verified Value</div>
                <div className="font-mono text-2xl sm:text-3xl font-extrabold text-cyanNeon-300 mt-0.5">
                  {formatMetricValue(pair.anchor.value, pair.anchor.unit)}
                </div>
              </div>
            </article>

            {/* Challenger Card */}
            <article
              className={`rounded-2xl border p-6 flex flex-col justify-between gap-4 transition ${
                revealedChoice === null
                  ? 'bg-[#0D111B] border-amber-400/35'
                  : revealedChoice.correct
                    ? 'bg-emerald-500/10 border-emerald-400/50'
                    : 'bg-rose-500/10 border-rose-400/50'
              }`}
            >
              <div>
                <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-amber-300">
                  Challenger ({pair.challenger.unit})
                </span>
                <h2 className="font-display text-2xl font-bold text-white mt-1">
                  {pair.challenger.label}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">{pair.challenger.subtitle}</p>
              </div>

              {revealedChoice === null ? (
                <div className="grid grid-cols-2 gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => handleGuess('higher')}
                    className="py-3.5 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-emerald-200 font-bold text-sm inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <ArrowUp size={16} aria-hidden="true" />
                    <span>Higher</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGuess('lower')}
                    className="py-3.5 px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-rose-200 font-bold text-sm inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <ArrowDown size={16} aria-hidden="true" />
                    <span>Lower</span>
                  </button>
                </div>
              ) : (
                <div className="pt-3 border-t border-white/[0.1] flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono uppercase text-slate-300">
                      {revealedChoice.tie
                        ? 'Exact Tie — Safe!'
                        : revealedChoice.correct
                          ? 'Spot On!'
                          : 'Streak Broken'}
                    </div>
                    <div className="font-mono text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
                      {formatMetricValue(pair.challenger.value, pair.challenger.unit)}
                    </div>
                  </div>
                  {gameOver ? (
                    <button
                      type="button"
                      onClick={() => resetDuel()}
                      className="px-4 py-2.5 rounded-xl tactile-play-btn text-xs sm:text-sm font-bold text-[#041318] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      <span>Play Again</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleContinue}
                      className="px-4 py-2.5 rounded-xl tactile-play-btn text-xs sm:text-sm font-bold text-[#041318] cursor-pointer shrink-0"
                    >
                      Next Country &rarr;
                    </button>
                  )}
                </div>
              )}
            </article>
          </div>

          {gameOver && (
            <div className="rounded-xl bg-[#090B11] border border-white/[0.08] px-4 py-3 flex items-center justify-between text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <Trophy size={15} className="text-amber-300" aria-hidden="true" />
                <span>
                  Final Streak: <strong className="font-mono text-white">{streak}</strong> (Best:{' '}
                  <strong className="font-mono text-amber-300">{bestStreak}</strong>)
                </span>
              </div>
              <button
                type="button"
                onClick={() => resetDuel()}
                className="text-cyanNeon-300 hover:underline font-semibold cursor-pointer"
              >
                New Duel
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
