import { useEffect, useState } from 'react';
import { ArrowLeft, Clapperboard, Eye, Film, RotateCcw, Trophy } from 'lucide-react';
import { loadEmojiMovies } from '../../data/arcadeClient';
import {
  evaluateEmojiMovieGuess,
  suggestEmojiMovies,
  type EmojiMoviePuzzle,
} from '../../utils/arcade/emojiMoviesEngine';

export const EMOJI_BEST_KEY = 'sursnap_emoji_best_v1';
const RUN_SIZE = 10;

type EraFilter = 'All' | 'Bollywood' | 'Pan-India' | 'Classics' | 'Hollywood';
const ERA_FILTERS: EraFilter[] = ['All', 'Bollywood', 'Pan-India', 'Classics', 'Hollywood'];

function readBestScore(): number {
  try {
    const raw = localStorage.getItem(EMOJI_BEST_KEY);
    const val = raw ? Number(raw) : 0;
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  try {
    localStorage.setItem(EMOJI_BEST_KEY, String(Math.round(score)));
  } catch {
    // Ignore storage failures
  }
}

function pickRunPuzzles(all: EmojiMoviePuzzle[], era: EraFilter): EmojiMoviePuzzle[] {
  const filtered = era === 'All' ? all : all.filter((m) => m.era === era);
  const pool = filtered.length > 0 ? [...filtered] : [...all];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(RUN_SIZE, pool.length));
}

interface EmojiMoviesViewProps {
  onBackHome: () => void;
}

export function EmojiMoviesView({ onBackHome }: EmojiMoviesViewProps) {
  const [catalog, setCatalog] = useState<EmojiMoviePuzzle[]>([]);
  const [era, setEra] = useState<EraFilter>('All');
  const [runList, setRunList] = useState<EmojiMoviePuzzle[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [roundIdx, setRoundIdx] = useState(0);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [query, setQuery] = useState('');
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => readBestScore());
  const [roundOutcome, setRoundOutcome] = useState<{
    solved: boolean;
    points: number;
  } | null>(null);
  const [wrongMsg, setWrongMsg] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadEmojiMovies()
      .then((movies) => {
        if (cancelled) return;
        setCatalog(movies);
        setRunList(pickRunPuzzles(movies, 'All'));
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('Could not load Cinema Emoji Quiz pack.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const currentMovie = runList[roundIdx] ?? null;
  const suggestions =
    roundOutcome === null && query.trim().length > 0
      ? suggestEmojiMovies(query, catalog, 5)
      : [];

  const startFreshRun = (nextEra: EraFilter = era) => {
    setEra(nextEra);
    setRunList(pickRunPuzzles(catalog, nextEra));
    setRoundIdx(0);
    setHintLevel(0);
    setQuery('');
    setScore(0);
    setRoundOutcome(null);
    setWrongMsg(null);
    setFinished(false);
  };

  const submitAnswer = (rawText: string) => {
    if (!currentMovie || roundOutcome !== null) return;
    const trimmed = rawText.trim();
    if (!trimmed) return;

    if (evaluateEmojiMovieGuess(trimmed, currentMovie)) {
      const pts = hintLevel === 0 ? 150 : hintLevel === 1 ? 100 : 60;
      const nextScore = score + pts;
      setScore(nextScore);
      setWrongMsg(null);
      setRoundOutcome({ solved: true, points: pts });
      if (nextScore > bestScore) {
        setBestScore(nextScore);
        saveBestScore(nextScore);
      }
      return;
    }

    setWrongMsg(`Not "${trimmed}". Reveal a hint or try another title.`);
  };

  const handleNext = () => {
    if (roundIdx + 1 >= runList.length) {
      setFinished(true);
      return;
    }
    setRoundIdx((prev) => prev + 1);
    setHintLevel(0);
    setQuery('');
    setRoundOutcome(null);
    setWrongMsg(null);
  };

  return (
    <section
      aria-label="Cinema Emoji Quiz"
      className="w-full max-w-4xl mx-auto flex flex-col gap-5"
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

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Cinema category">
          {ERA_FILTERS.map((opt) => (
            <button
              key={opt}
              type="button"
              aria-pressed={era === opt}
              onClick={() => startFreshRun(opt)}
              className={`analog-btn px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider border transition cursor-pointer ${
                era === opt
                  ? 'bg-umber border-terracotta text-cream font-semibold'
                  : 'bg-mahogany border-brass-taupe text-sand hover:text-cream'
              }`}
            >
              {opt === 'All' ? `All (${catalog.length || '...'})` : opt}
            </button>
          ))}
          <button
            type="button"
            onClick={() => startFreshRun()}
            className="analog-btn inline-flex items-center gap-1.5 px-3 py-1.5 bg-mahogany hover:bg-umber border border-brass-taupe hover:border-ochre font-mono text-[11px] uppercase text-sand hover:text-cream cursor-pointer"
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>New 10</span>
          </button>
        </div>
      </div>

      {/* Header Strip */}
      <div className="border border-brass-taupe bg-mahogany p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.12em] text-ochre">
            <Film size={13} aria-hidden="true" />
            <span>{catalog.length || 136} Films / 10-Film Sprint</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-cream mt-1">
            Cinema Emoji Quiz
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
          <div className="px-3.5 py-2 bg-espresso border border-brass-taupe text-center">
            <div className="text-[10px] uppercase text-clay">Film</div>
            <div className="text-sm font-bold text-cream">
              {runList.length > 0 ? `${Math.min(roundIdx + 1, runList.length)}/${runList.length}` : '0/0'}
            </div>
          </div>
          <div className="px-3.5 py-2 bg-espresso border border-brass-taupe text-center">
            <div className="text-[10px] uppercase text-clay">Score</div>
            <div className="text-sm font-bold text-terracotta">{score}</div>
          </div>
          <div className="px-3.5 py-2 bg-espresso border border-ochre text-center">
            <div className="text-[10px] uppercase text-ochre">Best</div>
            <div className="text-sm font-bold text-cream">{bestScore}</div>
          </div>
        </div>
      </div>

      {loading && (
        <div className="bg-mahogany border border-brass-taupe p-12 text-center text-xs font-mono text-sand">
          Rolling film reels...
        </div>
      )}

      {!loading && loadError && (
        <div className="bg-rust/15 border border-rust p-6 text-sm text-cream">
          {loadError}
        </div>
      )}

      {!loading && !loadError && finished && (
        <div className="bg-mahogany border border-ochre p-8 flex flex-col items-center text-center gap-4">
          <Trophy size={32} className="text-ochre" aria-hidden="true" />
          <div>
            <h2 className="font-display text-2xl font-semibold text-cream">Showtime Complete</h2>
            <p className="text-sm text-sand mt-1">
              Final score: <strong className="font-mono text-terracotta tabular-nums">{score} pts</strong> across{' '}
              {runList.length} films.
            </p>
          </div>
          <button
            type="button"
            onClick={() => startFreshRun()}
            className="analog-btn px-6 py-3 bg-terracotta hover:bg-terracotta-warm border border-terracotta font-mono text-xs font-bold uppercase tracking-wider text-cream cursor-pointer"
          >
            Play Next 10 Films
          </button>
        </div>
      )}

      {!loading && !loadError && !finished && currentMovie && (
        <div className="bg-mahogany border border-brass-taupe p-5 sm:p-7 flex flex-col gap-5">
          <div className="bg-espresso border border-brass-taupe py-8 px-4 text-center">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-clay mb-3">
              {currentMovie.era} / Guess the Film ({hintLevel === 0 ? 150 : hintLevel === 1 ? 100 : 60} pts)
            </div>
            <div className="text-4xl sm:text-5xl tracking-[0.22em] select-none" aria-label={currentMovie.emojis}>
              {currentMovie.emojis}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {hintLevel >= 1 && (
                <span className="px-3 py-1 bg-espresso border border-ochre font-mono text-ochre">
                  Year: {currentMovie.year} ({currentMovie.era})
                </span>
              )}
              {hintLevel >= 2 && (
                <span className="px-3 py-1 bg-espresso border border-bronze text-cream">
                  Clue: {currentMovie.hint}
                </span>
              )}
            </div>

            {roundOutcome === null && hintLevel < 2 && (
              <button
                type="button"
                onClick={() => setHintLevel((prev) => (prev === 0 ? 1 : 2))}
                className="analog-btn px-3.5 py-1.5 bg-espresso hover:bg-umber border border-bronze text-ochre font-mono text-[11px] uppercase inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Eye size={13} aria-hidden="true" />
                <span>{hintLevel === 0 ? 'Hint 1: Year (-50)' : 'Hint 2: Plot (-40)'}</span>
              </button>
            )}
          </div>

          {roundOutcome === null ? (
            <div className="flex flex-col gap-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitAnswer(query);
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (wrongMsg) setWrongMsg(null);
                  }}
                  placeholder="Type movie title (DDLJ, RRR, Sholay, Inception...)"
                  className="flex-1 min-w-0 px-4 py-3 bg-espresso border border-brass-taupe focus:border-terracotta outline-none text-sm text-cream placeholder:text-clay"
                />
                <button
                  type="submit"
                  className="analog-btn px-5 py-3 bg-terracotta hover:bg-terracotta-warm border border-terracotta font-mono text-xs font-bold uppercase tracking-wider text-cream inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Clapperboard size={15} aria-hidden="true" />
                  <span>Guess Film</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRoundOutcome({ solved: false, points: 0 })}
                  className="analog-btn px-4 py-3 bg-espresso hover:bg-umber border border-brass-taupe font-mono text-xs uppercase text-sand cursor-pointer shrink-0"
                >
                  Skip
                </button>
              </form>

              {suggestions.length > 0 && (
                <div className="bg-espresso border border-bronze divide-y divide-brass-taupe/60">
                  {suggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setQuery(item.title);
                        submitAnswer(item.title);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs text-cream hover:bg-umber flex items-center justify-between cursor-pointer"
                    >
                      <span className="font-semibold">{item.title}</span>
                      <span className="font-mono text-clay">{item.year}</span>
                    </button>
                  ))}
                </div>
              )}

              {wrongMsg && (
                <p className="text-xs text-ochre bg-espresso border border-ochre px-3.5 py-2">
                  {wrongMsg}
                </p>
              )}
            </div>
          ) : (
            <div
              className={`border p-4 flex flex-wrap items-center justify-between gap-3 ${
                roundOutcome.solved
                  ? 'bg-sage/15 border-sage'
                  : 'bg-espresso border-brass-taupe'
              }`}
            >
              <div>
                <div className="text-[11px] font-mono uppercase text-ochre">
                  {roundOutcome.solved ? `Correct (+${roundOutcome.points} pts)` : 'Skipped'}
                </div>
                <div className="font-display text-lg sm:text-xl font-semibold text-cream mt-0.5">
                  {currentMovie.title} ({currentMovie.year})
                </div>
                <p className="text-xs text-sand mt-0.5">{currentMovie.hint}</p>
              </div>
              <button
                type="button"
                onClick={handleNext}
                className="analog-btn px-5 py-2.5 bg-terracotta hover:bg-terracotta-warm border border-terracotta font-mono text-xs font-bold uppercase text-cream cursor-pointer shrink-0"
              >
                {roundIdx + 1 >= runList.length ? 'Finish Sprint' : 'Next Film ->'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
