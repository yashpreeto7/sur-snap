import { useEffect, useState } from 'react';
import { ArrowLeft, Grid2X2, Heart, RotateCcw, Shuffle, Sparkles, X } from 'lucide-react';
import { loadConnectionsPuzzles } from '../../data/arcadeClient';
import {
  evaluateConnectionsGuess,
  getUnsolvedWords,
  shuffleWords,
  type ConnectionsDifficulty,
  type ConnectionsGroup,
  type ConnectionsPuzzle,
} from '../../utils/arcade/connectionsEngine';

export const CONNECTIONS_BEST_KEY = 'sursnap_connections_best_v1';
const MAX_MISTAKES = 4;

const GROUP_STYLES: Record<ConnectionsDifficulty, string> = {
  1: 'bg-amber-400/20 border-amber-400/55 text-amber-100',
  2: 'bg-emerald-500/20 border-emerald-400/55 text-emerald-100',
  3: 'bg-cyanNeon-500/20 border-cyanNeon-400/55 text-cyanNeon-100',
  4: 'bg-fuchsia-500/20 border-fuchsia-400/55 text-fuchsia-100',
};

function readSolvedCount(): number {
  try {
    const raw = localStorage.getItem(CONNECTIONS_BEST_KEY);
    const val = raw ? Number(raw) : 0;
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  } catch {
    return 0;
  }
}

function saveSolvedCount(count: number): void {
  try {
    localStorage.setItem(CONNECTIONS_BEST_KEY, String(count));
  } catch {
    // Ignore storage failures
  }
}

interface ConnectionsViewProps {
  onBackHome: () => void;
}

export function ConnectionsView({ onBackHome }: ConnectionsViewProps) {
  const [puzzles, setPuzzles] = useState<ConnectionsPuzzle[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [boardWords, setBoardWords] = useState<string[]>([]);
  const [selectedWords, setSelectedWords] = useState<string[]>([]);
  const [solvedGroups, setSolvedGroups] = useState<ConnectionsGroup[]>([]);
  const [mistakesLeft, setMistakesLeft] = useState(MAX_MISTAKES);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [totalSolvedPuzzles, setTotalSolvedPuzzles] = useState<number>(() => readSolvedCount());

  const currentPuzzle = puzzles[puzzleIdx] ?? null;

  const initPuzzleState = (puzzle: ConnectionsPuzzle) => {
    setSolvedGroups([]);
    setSelectedWords([]);
    setMistakesLeft(MAX_MISTAKES);
    setFeedback(null);
    setBoardWords(shuffleWords(getUnsolvedWords(puzzle, new Set())));
  };

  useEffect(() => {
    let cancelled = false;
    loadConnectionsPuzzles()
      .then((loaded) => {
        if (cancelled) return;
        setPuzzles(loaded);
        if (loaded[0]) {
          setBoardWords(shuffleWords(getUnsolvedWords(loaded[0], new Set())));
        }
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('Could not load 4x4 Word Connections puzzles.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const solvedDiffSet = new Set<ConnectionsDifficulty>(
    solvedGroups.map((g) => g.difficulty),
  );
  const isWon = currentPuzzle !== null && solvedGroups.length === currentPuzzle.groups.length;
  const isLost = mistakesLeft <= 0 && !isWon;
  const isFinished = isWon || isLost;

  const toggleWord = (word: string) => {
    if (isFinished) return;
    setFeedback(null);
    setSelectedWords((prev) => {
      if (prev.includes(word)) {
        return prev.filter((item) => item !== word);
      }
      if (prev.length >= 4) return prev;
      return [...prev, word];
    });
  };

  const handleSubmit = () => {
    if (!currentPuzzle || isFinished || selectedWords.length !== 4) return;
    const result = evaluateConnectionsGuess(currentPuzzle, selectedWords, solvedDiffSet);

    if (result.outcome === 'solved') {
      const nextSolved = [...solvedGroups, result.group];
      const nextDiffSet = new Set(nextSolved.map((g) => g.difficulty));
      setSolvedGroups(nextSolved);
      setSelectedWords([]);
      setBoardWords(shuffleWords(getUnsolvedWords(currentPuzzle, nextDiffSet)));
      setFeedback(`Found "${result.group.category}"!`);
      if (nextSolved.length === currentPuzzle.groups.length) {
        const nextTotal = totalSolvedPuzzles + 1;
        setTotalSolvedPuzzles(nextTotal);
        saveSolvedCount(nextTotal);
      }
      return;
    }

    if (result.outcome === 'invalid') {
      setFeedback(result.message);
      return;
    }

    const nextMistakes = Math.max(0, mistakesLeft - 1);
    setMistakesLeft(nextMistakes);
    if (nextMistakes === 0) {
      // Reveal remaining groups clearly on loss
      const remaining = currentPuzzle.groups.filter((g) => !solvedDiffSet.has(g.difficulty));
      setSolvedGroups([...solvedGroups, ...remaining]);
      setBoardWords([]);
      setSelectedWords([]);
      setFeedback('Out of lives — full board revealed below.');
    } else {
      setFeedback(result.outcome === 'one-away' ? 'One away! 3 of 4 belong together.' : 'Not a matching group.');
    }
  };

  const handleSelectPuzzle = (idx: number) => {
    const next = puzzles[idx];
    if (!next) return;
    setPuzzleIdx(idx);
    initPuzzleState(next);
  };

  return (
    <section
      aria-label="4x4 Word Connections"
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

        {puzzles.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="conn-puzzle-select" className="text-xs text-slate-400">
              Board:
            </label>
            <select
              id="conn-puzzle-select"
              value={puzzleIdx}
              onChange={(e) => handleSelectPuzzle(Number(e.target.value))}
              className="px-3 py-1.5 rounded-xl bg-[#090B11] border border-white/[0.1] text-xs font-semibold text-white"
            >
              {puzzles.map((p, i) => (
                <option key={p.id} value={i}>
                  #{i + 1} · {p.title} ({p.difficulty})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Header Strip */}
      <div className="rounded-2xl bg-[#0B0E17] border border-emerald-400/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.14em] text-emerald-300">
            <Grid2X2 size={13} aria-hidden="true" />
            <span>4 Groups of 4 · Desi &amp; Pop Culture Logic</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
            {currentPuzzle ? currentPuzzle.title : '4x4 Connections'}
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="px-3.5 py-2 rounded-xl bg-[#090B11] border border-white/[0.08] flex items-center gap-1.5">
            {Array.from({ length: MAX_MISTAKES }).map((_, i) => (
              <Heart
                key={i}
                size={14}
                className={i < mistakesLeft ? 'text-rose-400 fill-rose-400' : 'text-slate-700'}
                aria-hidden="true"
              />
            ))}
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-[#090B11] border border-emerald-400/25 text-center">
            <div className="text-[10px] font-mono uppercase text-emerald-300">Cleared</div>
            <div className="font-mono text-sm font-bold text-white">{totalSolvedPuzzles}</div>
          </div>
        </div>
      </div>

      {loading && (
        <div className="rounded-2xl bg-[#090B11] border border-white/[0.08] p-12 text-center text-xs font-mono text-slate-400">
          Shuffling 4x4 grid...
        </div>
      )}

      {!loading && loadError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-400/40 p-6 text-sm text-rose-200">
          {loadError}
        </div>
      )}

      {!loading && !loadError && currentPuzzle && (
        <div className="rounded-2xl bg-[#0D111B] border border-white/[0.09] p-4 sm:p-6 flex flex-col gap-3.5">
          {/* Solved Group Banners */}
          {solvedGroups.map((group) => (
            <div
              key={group.category}
              className={`rounded-xl border px-4 py-3 text-center ${GROUP_STYLES[group.difficulty]}`}
            >
              <div className="text-xs font-bold uppercase tracking-wide">{group.category}</div>
              <div className="text-[11px] font-mono mt-0.5 opacity-90">
                {group.words.join(' · ')}
              </div>
            </div>
          ))}

          {/* Unsolved 4x4 Tile Grid */}
          {boardWords.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" role="group" aria-label="Word tiles">
              {boardWords.map((word) => {
                const selected = selectedWords.includes(word);
                return (
                  <button
                    key={word}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleWord(word)}
                    className={`min-h-[58px] px-2.5 py-2 rounded-xl border font-bold text-xs sm:text-sm uppercase tracking-wide transition cursor-pointer ${
                      selected
                        ? 'bg-cyanNeon-500/25 border-cyanNeon-400 text-white shadow-[0_0_16px_-4px_rgba(34,211,238,0.5)]'
                        : 'bg-[#090B11] hover:bg-white/[0.05] border-white/[0.1] text-slate-200'
                    }`}
                  >
                    {word}
                  </button>
                );
              })}
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className={`rounded-xl border px-3.5 py-2 text-xs font-medium text-center ${
                isWon
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                  : 'bg-white/[0.04] border-white/10 text-slate-200'
              }`}
            >
              {feedback}
            </div>
          )}

          {/* Action Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            {isFinished ? (
              <div className="w-full flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <Sparkles size={14} className="text-emerald-300" aria-hidden="true" />
                  {isWon ? 'Clean sweep!' : 'Better luck on the next board.'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => initPuzzleState(currentPuzzle)}
                    className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    <span>Replay</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectPuzzle((puzzleIdx + 1) % puzzles.length)}
                    className="px-5 py-2 rounded-xl tactile-play-btn text-xs font-bold text-[#041318] cursor-pointer"
                  >
                    Next Puzzle &rarr;
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBoardWords((prev) => shuffleWords(prev))}
                    className="px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Shuffle size={13} aria-hidden="true" />
                    <span>Shuffle</span>
                  </button>
                  <button
                    type="button"
                    disabled={selectedWords.length === 0}
                    onClick={() => setSelectedWords([])}
                    className="px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <X size={13} aria-hidden="true" />
                    <span>Deselect ({selectedWords.length}/4)</span>
                  </button>
                </div>
                <button
                  type="button"
                  disabled={selectedWords.length !== 4}
                  onClick={handleSubmit}
                  className="px-5 py-2.5 rounded-xl tactile-play-btn text-xs sm:text-sm font-bold text-[#041318] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Submit Group
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
