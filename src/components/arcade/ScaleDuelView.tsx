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
      className="w-full max-w-5xl mx-auto flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="analog-btn inline-flex items-center gap-1.5 px-3 py-1.5 bg-mahogany hover:bg-umber border border-brass-taupe hover:border-ochre font-mono text-xs uppercase text-sand hover:text-cream transition cursor-pointer"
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
              className={`analog-btn px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider border transition cursor-pointer ${
                deck === opt.id
                  ? 'bg-umber border-ochre text-ochre font-semibold'
                  : 'bg-mahogany border-brass-taupe text-sand hover:text-cream'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Header Strip */}
      <div className="border border-brass-taupe bg-mahogany p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-[0.12em] text-ochre">
            <Scale size={13} aria-hidden="true" />
            <span>World Country Duels</span>
            {countryCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-espresso border border-bronze text-sage text-[10px]">
                <Globe2 size={11} aria-hidden="true" />
                <span>LIVE API / {countryCount} COUNTRIES</span>
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-cream mt-1">
            Scale Duel
          </h1>
          <p className="text-xs text-sand mt-0.5">
            Higher or lower across {items.length} comparable records from {apiSource}.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
          <div className="px-3.5 py-2 bg-espresso border border-brass-taupe text-center">
            <div className="text-[10px] uppercase text-clay">Streak</div>
            <div className="text-sm font-bold text-terracotta">{streak}</div>
          </div>
          <div className="px-3.5 py-2 bg-espresso border border-ochre text-center">
            <div className="text-[10px] uppercase text-ochre">Best</div>
            <div className="text-sm font-bold text-cream">{bestStreak}</div>
          </div>
        </div>
      </div>

      {loading && (
        <div className="bg-mahogany border border-brass-taupe p-12 text-center text-xs font-mono text-sand">
          Fetching live country statistics across 200+ nations...
        </div>
      )}

      {!loading && loadError && (
        <div className="bg-rust/15 border border-rust p-6 text-sm text-cream flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="analog-btn px-3 py-1.5 bg-espresso border border-bronze font-mono text-xs uppercase text-cream cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !loadError && pair && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Anchor Card */}
            <article className="bg-mahogany border border-brass-taupe p-6 flex flex-col justify-between gap-4">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-clay">
                  Benchmark Country / {pair.anchor.deck.toUpperCase()}
                </span>
                <h2 className="font-display text-2xl font-semibold text-cream mt-1">
                  {pair.anchor.label}
                </h2>
                <p className="text-xs text-sand mt-0.5">{pair.anchor.subtitle}</p>
              </div>
              <div className="pt-3 border-t border-brass-taupe">
                <div className="text-[10px] font-mono uppercase text-clay">Verified Value</div>
                <div className="font-mono text-2xl sm:text-3xl font-bold text-ochre mt-0.5 tabular-nums">
                  {formatMetricValue(pair.anchor.value, pair.anchor.unit)}
                </div>
              </div>
            </article>

            {/* Challenger Card */}
            <article
              className={`border p-6 flex flex-col justify-between gap-4 transition ${
                revealedChoice === null
                  ? 'bg-mahogany border-terracotta'
                  : revealedChoice.correct
                    ? 'bg-sage/15 border-sage'
                    : 'bg-rust/15 border-rust'
              }`}
            >
              <div>
                <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-terracotta">
                  Challenger ({pair.challenger.unit})
                </span>
                <h2 className="font-display text-2xl font-semibold text-cream mt-1">
                  {pair.challenger.label}
                </h2>
                <p className="text-xs text-sand mt-0.5">{pair.challenger.subtitle}</p>
              </div>

              {revealedChoice === null ? (
                <div className="grid grid-cols-2 gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => handleGuess('higher')}
                    className="analog-btn py-3.5 px-4 bg-espresso hover:bg-umber border border-sage text-sage font-mono text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowUp size={15} aria-hidden="true" />
                    <span>Higher</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGuess('lower')}
                    className="analog-btn py-3.5 px-4 bg-espresso hover:bg-umber border border-rust text-rust font-mono text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowDown size={15} aria-hidden="true" />
                    <span>Lower</span>
                  </button>
                </div>
              ) : (
                <div className="pt-3 border-t border-brass-taupe flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono uppercase text-sand">
                      {revealedChoice.tie
                        ? 'Exact Tie (Safe)'
                        : revealedChoice.correct
                          ? 'Correct'
                          : 'Streak Ended'}
                    </div>
                    <div className="font-mono text-2xl sm:text-3xl font-bold text-cream mt-0.5 tabular-nums">
                      {formatMetricValue(pair.challenger.value, pair.challenger.unit)}
                    </div>
                  </div>
                  {gameOver ? (
                    <button
                      type="button"
                      onClick={() => resetDuel()}
                      className="analog-btn px-4 py-2.5 bg-terracotta hover:bg-terracotta-warm border border-terracotta font-mono text-xs font-bold uppercase text-cream inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      <span>Play Again</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleContinue}
                      className="analog-btn px-4 py-2.5 bg-terracotta hover:bg-terracotta-warm border border-terracotta font-mono text-xs font-bold uppercase text-cream cursor-pointer shrink-0"
                    >
                      Next Country &rarr;
                    </button>
                  )}
                </div>
              )}
            </article>
          </div>

          {gameOver && (
            <div className="bg-mahogany border border-brass-taupe px-4 py-3 flex items-center justify-between text-xs text-sand">
              <div className="flex items-center gap-2">
                <Trophy size={15} className="text-ochre" aria-hidden="true" />
                <span>
                  Final Streak: <strong className="font-mono text-cream tabular-nums">{streak}</strong> (Best:{' '}
                  <strong className="font-mono text-ochre tabular-nums">{bestStreak}</strong>)
                </span>
              </div>
              <button
                type="button"
                onClick={() => resetDuel()}
                className="font-mono uppercase text-terracotta hover:underline font-semibold cursor-pointer"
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
