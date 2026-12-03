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

    setWrongMsg(`Not "${trimmed}" — reveal a hint or try another title.`);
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
      className="w-full max-w-3xl mx-auto flex flex-col gap-5 py-1"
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

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Cinema category">
          {ERA_FILTERS.map((opt) => (
            <button
              key={opt}
              type="button"
              aria-pressed={era === opt}
              onClick={() => startFreshRun(opt)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                era === opt
                  ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                  : 'bg-[#090B11] border-white/[0.09] text-slate-400 hover:text-white'
              }`}
            >
              {opt === 'All' ? `All (${catalog.length || '...'})` : opt}
            </button>
          ))}
          <button
            type="button"
            onClick={() => startFreshRun()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-slate-300 hover:text-white transition cursor-pointer"
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>New 10</span>
          </button>
        </div>
      </div>

      {/* Header Strip */}
      <div className="rounded-2xl bg-[#0B0E17] border border-rose-400/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.14em] text-rose-300">
            <Film size={13} aria-hidden="true" />
            <span>{catalog.length || 130}+ Films Decoded · 10-Film Sprint</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
            Cinema Emoji Quiz
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="px-3.5 py-2 rounded-xl bg-[#090B11] border border-white/[0.08] text-center">
            <div className="text-[10px] font-mono uppercase text-slate-400">Film</div>
            <div className="font-mono text-sm font-bold text-white">
              {runList.length > 0 ? `${Math.min(roundIdx + 1, runList.length)}/${runList.length}` : '—'}
            </div>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-[#090B11] border border-white/[0.08] text-center">
            <div className="text-[10px] font-mono uppercase text-slate-400">Score</div>
            <div className="font-mono text-sm font-bold text-rose-300">{score}</div>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-[#090B11] border border-amber-400/25 text-center">
            <div className="text-[10px] font-mono uppercase text-amber-300">Best</div>
            <div className="font-mono text-sm font-bold text-white">{bestScore}</div>
          </div>
        </div>
      </div>

      {loading && (
        <div className="rounded-2xl bg-[#090B11] border border-white/[0.08] p-12 text-center text-xs font-mono text-slate-400">
          Rolling film reels...
        </div>
      )}

      {!loading && loadError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-400/40 p-6 text-sm text-rose-200">
          {loadError}
        </div>
      )}

      {!loading && !loadError && finished && (
        <div className="rounded-2xl bg-[#0D111B] border border-rose-400/40 p-7 flex flex-col items-center text-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/45 flex items-center justify-center text-amber-300">
            <Trophy size={24} aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-extrabold text-white">Showtime Complete</h2>
            <p className="text-sm text-slate-400 mt-1">
              Final score: <strong className="font-mono text-rose-300">{score} pts</strong> across{' '}
              {runList.length} films.
            </p>
          </div>
          <button
            type="button"
            onClick={() => startFreshRun()}
            className="px-6 py-3 rounded-xl tactile-play-btn text-sm font-bold text-[#041318] cursor-pointer"
          >
            Play Next 10 Films
          </button>
        </div>
      )}

      {!loading && !loadError && !finished && currentMovie && (
        <div className="rounded-2xl bg-[#0D111B] border border-white/[0.09] p-5 sm:p-7 flex flex-col gap-5">
          <div className="rounded-2xl bg-[#090B11] border border-white/[0.08] py-8 px-4 text-center">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-slate-400 mb-3">
              {currentMovie.era} · Guess the Movie ({hintLevel === 0 ? 150 : hintLevel === 1 ? 100 : 60} pts)
            </div>
            <div className="text-4xl sm:text-5xl tracking-[0.22em] select-none" aria-label={currentMovie.emojis}>
              {currentMovie.emojis}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {hintLevel >= 1 && (
                <span className="px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/35 font-mono text-amber-200">
                  Release Year: {currentMovie.year} ({currentMovie.era})
                </span>
              )}
              {hintLevel >= 2 && (
                <span className="px-3 py-1 rounded-full bg-cyanNeon-500/15 border border-cyanNeon-400/35 text-cyanNeon-100">
                  Plot Clue: {currentMovie.hint}
                </span>
              )}
            </div>

            {roundOutcome === null && hintLevel < 2 && (
              <button
                type="button"
                onClick={() => setHintLevel((prev) => (prev === 0 ? 1 : 2))}
                className="px-3.5 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Eye size={13} aria-hidden="true" />
                <span>{hintLevel === 0 ? 'Hint 1: Year (-50 pts)' : 'Hint 2: Cast/Plot (-40 pts)'}</span>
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
                  className="flex-1 min-w-0 px-4 py-3 rounded-xl bg-[#090B11] border border-white/[0.12] focus:border-rose-400 outline-none text-sm text-white placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  className="px-5 py-3 rounded-xl tactile-play-btn text-sm font-bold text-[#041318] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Clapperboard size={15} aria-hidden="true" />
                  <span>Guess Film</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRoundOutcome({ solved: false, points: 0 })}
                  className="px-4 py-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-300 cursor-pointer shrink-0"
                >
                  Skip
                </button>
              </form>

              {suggestions.length > 0 && (
                <div className="rounded-xl bg-[#090B11] border border-white/[0.09] divide-y divide-white/[0.06]">
                  {suggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setQuery(item.title);
                        submitAnswer(item.title);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
                    >
                      <span className="font-semibold">{item.title}</span>
                      <span className="font-mono text-slate-400">{item.year}</span>
                    </button>
                  ))}
                </div>
              )}

              {wrongMsg && (
                <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3.5 py-2">
                  {wrongMsg}
                </p>
              )}
            </div>
          ) : (
            <div
              className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                roundOutcome.solved
                  ? 'bg-emerald-500/15 border-emerald-400/45'
                  : 'bg-white/[0.04] border-white/10'
              }`}
            >
              <div>
                <div className="text-[11px] font-mono uppercase text-slate-300">
                  {roundOutcome.solved ? `Correct! +${roundOutcome.points} pts` : 'Skipped'}
                </div>
                <div className="font-display text-lg font-bold text-white mt-0.5">
                  {currentMovie.title} ({currentMovie.year})
                </div>
                <p className="text-xs text-slate-300 mt-0.5">{currentMovie.hint}</p>
              </div>
              <button
                type="button"
                onClick={handleNext}
                className="px-5 py-2.5 rounded-xl tactile-play-btn text-xs sm:text-sm font-bold text-[#041318] cursor-pointer shrink-0"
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
