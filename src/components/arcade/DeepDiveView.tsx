import { useEffect, useRef, useState } from 'react';
import { Anchor, ArrowLeft, Compass, RotateCcw, Sparkles, Trophy, Users } from 'lucide-react';
import { loadRarePrompts } from '../../data/arcadeClient';
import {
  getSortedRevealAnswers,
  matchPromptAnswer,
  type DeepDiveMatchResult,
  type DeepDiveVariant,
  type RarePrompt,
} from '../../utils/arcade/deepDiveEngine';

export const DEEP_DIVE_BEST_KEY = 'sursnap_deepdive_best_v1';
const TOTAL_RUN_ROUNDS = 5;

function readSavedBest(): number {
  try {
    const raw = localStorage.getItem(DEEP_DIVE_BEST_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
  } catch {
    return 0;
  }
}

function saveBest(score: number): void {
  try {
    localStorage.setItem(DEEP_DIVE_BEST_KEY, String(Math.round(score)));
  } catch {
    // Ignore storage failures
  }
}

function pickPromptsForRun(allPrompts: RarePrompt[]): RarePrompt[] {
  const copy = [...allPrompts];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(TOTAL_RUN_ROUNDS, copy.length));
}

interface DeepDiveViewProps {
  onBackHome: () => void;
  onPlayMultiplayer?: () => void;
}

const TIER_STYLES: Record<DeepDiveMatchResult['rarityTier'], string> = {
  surface: 'bg-slate-500/15 border-slate-400/35 text-slate-200',
  twilight: 'bg-cyanNeon-500/15 border-cyanNeon-400/40 text-cyanNeon-200',
  midnight: 'bg-indigo-500/20 border-indigo-400/45 text-indigo-200',
  abyssal: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200',
};

export function DeepDiveView({ onBackHome, onPlayMultiplayer }: DeepDiveViewProps) {
  const [allPrompts, setAllPrompts] = useState<RarePrompt[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [variant, setVariant] = useState<DeepDiveVariant>('deep-dive');
  const [runPrompts, setRunPrompts] = useState<RarePrompt[]>([]);
  const [roundIdx, setRoundIdx] = useState(0);
  const [totalScore, setTotalScore] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => readSavedBest());
  const [guessText, setGuessText] = useState('');
  const [attemptMissMsg, setAttemptMissMsg] = useState<string | null>(null);
  const [roundResult, setRoundResult] = useState<DeepDiveMatchResult | 'skipped' | null>(null);
  const [runFinished, setRunFinished] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    loadRarePrompts()
      .then((prompts) => {
        if (cancelled) return;
        setAllPrompts(prompts);
        setRunPrompts(pickPromptsForRun(prompts));
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('Could not load Deep Dive trivia prompts.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const currentPrompt = runPrompts[roundIdx] ?? null;

  const startFreshRun = (nextVariant: DeepDiveVariant = variant) => {
    if (allPrompts.length === 0) return;
    setVariant(nextVariant);
    setRunPrompts(pickPromptsForRun(allPrompts));
    setRoundIdx(0);
    setTotalScore(0);
    setGuessText('');
    setAttemptMissMsg(null);
    setRoundResult(null);
    setRunFinished(false);
  };

  const handleSubmitGuess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPrompt || roundResult !== null) return;
    const trimmed = guessText.trim();
    if (!trimmed) return;

    const match = matchPromptAnswer(trimmed, currentPrompt, variant);
    if (!match.matched || !match.entry) {
      setAttemptMissMsg(
        `"${trimmed}" is not in our verified chart for this prompt — try another valid answer!`,
      );
      return;
    }

    const nextScore = totalScore + match.points;
    setAttemptMissMsg(null);
    setRoundResult(match);
    setTotalScore(nextScore);
    if (nextScore > bestScore) {
      setBestScore(nextScore);
      saveBest(nextScore);
    }
  };

  const handleSkipPrompt = () => {
    if (!currentPrompt || roundResult !== null) return;
    setAttemptMissMsg(null);
    setRoundResult('skipped');
  };

  const handleNextRound = () => {
    if (roundIdx + 1 >= runPrompts.length) {
      setRunFinished(true);
      return;
    }
    setRoundIdx((prev) => prev + 1);
    setGuessText('');
    setAttemptMissMsg(null);
    setRoundResult(null);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const revealRows = currentPrompt
    ? getSortedRevealAnswers(currentPrompt, variant).slice(0, 10)
    : [];

  return (
    <section
      aria-label="Deep Dive Trivia (Krillion)"
      className="w-full max-w-4xl mx-auto flex flex-col gap-5 py-1"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-slate-300 hover:text-white transition cursor-pointer"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Home</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-xl bg-[#090B11] border border-white/[0.08] p-0.5"
            role="group"
            aria-label="Scoring twist"
          >
            {(
              [
                { id: 'deep-dive', label: 'Deep Dive (Rare)' },
                { id: 'crowd-pleaser', label: 'Crowd Pleaser' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={variant === opt.id}
                onClick={() => startFreshRun(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  variant === opt.id
                    ? 'bg-cyanNeon-500/20 text-cyanNeon-200 border border-cyanNeon-400/45'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {onPlayMultiplayer && (
            <button
              type="button"
              onClick={onPlayMultiplayer}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-400/40 text-xs font-semibold text-fuchsia-200 transition cursor-pointer"
            >
              <Users size={13} aria-hidden="true" />
              <span>Play With Friends</span>
            </button>
          )}
        </div>
      </div>

      {/* Hero Status Strip */}
      <div className="rounded-2xl bg-[#0B0E17] border border-cyanNeon-400/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.14em] text-cyanNeon-300">
            <Anchor size={13} aria-hidden="true" />
            <span>
              {variant === 'deep-dive'
                ? 'Krillion-Style Rare Trivia · Rarer = Deeper = Higher Score'
                : 'Noillirk Twist · Pick the #1 Most Obvious Answer'}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
            Deep Dive Trivia
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="px-3.5 py-2 rounded-xl bg-[#090B11] border border-white/[0.08] text-center">
            <div className="text-[10px] font-mono uppercase text-slate-400">Round</div>
            <div className="font-mono text-sm font-bold text-white">
              {runPrompts.length > 0 ? `${Math.min(roundIdx + 1, runPrompts.length)}/${runPrompts.length}` : '—'}
            </div>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-[#090B11] border border-white/[0.08] text-center">
            <div className="text-[10px] font-mono uppercase text-slate-400">Run Score</div>
            <div className="font-mono text-sm font-bold text-cyanNeon-300">{totalScore} pts</div>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-[#090B11] border border-amber-400/25 text-center">
            <div className="text-[10px] font-mono uppercase text-amber-300">Best</div>
            <div className="font-mono text-sm font-bold text-white">{bestScore} pts</div>
          </div>
        </div>
      </div>

      {loading && (
        <div className="rounded-2xl bg-[#090B11] border border-white/[0.08] p-12 text-center text-xs font-mono text-slate-400">
          Sounding the ocean floor...
        </div>
      )}

      {!loading && loadError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-400/40 p-6 text-sm text-rose-200">
          {loadError}
        </div>
      )}

      {!loading && !loadError && runFinished && (
        <div className="rounded-2xl bg-[#0D111B] border border-cyanNeon-400/40 p-7 flex flex-col items-center text-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/45 flex items-center justify-center text-amber-300">
            <Trophy size={24} aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-extrabold text-white">
              Expedition Complete
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              You scored <strong className="text-cyanNeon-300 font-mono">{totalScore} pts</strong>{' '}
              across {runPrompts.length} prompts in{' '}
              {variant === 'deep-dive' ? 'Deep Dive (Rare)' : 'Crowd Pleaser'} mode.
            </p>
          </div>
          <button
            type="button"
            onClick={() => startFreshRun()}
            className="px-6 py-3 rounded-xl tactile-play-btn text-sm font-bold text-[#041318] inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>Play Another 5 Prompts</span>
          </button>
        </div>
      )}

      {!loading && !loadError && !runFinished && currentPrompt && (
        <div className="rounded-2xl bg-[#0D111B] border border-white/[0.09] p-5 sm:p-7 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-mono uppercase tracking-[0.1em] text-slate-300">
              {currentPrompt.category}
            </span>
            <span className="text-xs font-mono text-slate-400">
              {currentPrompt.answers.length} valid charted answers
            </span>
          </div>

          <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-snug">
            {currentPrompt.prompt}
          </h2>

          {roundResult === null ? (
            <form onSubmit={handleSubmitGuess} className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  ref={inputRef}
                  type="text"
                  value={guessText}
                  onChange={(e) => {
                    setGuessText(e.target.value);
                    if (attemptMissMsg) setAttemptMissMsg(null);
                  }}
                  placeholder={
                    variant === 'deep-dive'
                      ? 'Type a rare valid answer to dive deep (e.g. a deep-cut)...'
                      : 'Type the most obvious answer the crowd would pick...'
                  }
                  className="flex-1 min-w-0 px-4 py-3 rounded-xl bg-[#090B11] border border-white/[0.12] focus:border-cyanNeon-400 outline-none text-sm text-white placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  className="px-5 py-3 rounded-xl tactile-play-btn text-sm font-bold text-[#041318] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Compass size={15} aria-hidden="true" />
                  <span>Lock Answer</span>
                </button>
                <button
                  type="button"
                  onClick={handleSkipPrompt}
                  className="px-4 py-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-300 cursor-pointer shrink-0"
                >
                  Reveal Answers
                </button>
              </div>
              {attemptMissMsg && (
                <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3.5 py-2">
                  {attemptMissMsg}
                </p>
              )}
            </form>
          ) : (
            <div className="flex flex-col gap-4">
              {roundResult === 'skipped' ? (
                <div className="rounded-xl bg-white/[0.04] border border-white/10 px-4 py-3 text-sm text-slate-300">
                  Prompt skipped — here is how deep each charted answer goes.
                </div>
              ) : (
                <div
                  className={`rounded-xl border px-4 py-3.5 flex flex-col gap-2.5 ${
                    TIER_STYLES[roundResult.rarityTier]
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-mono uppercase tracking-[0.12em] opacity-85">
                        {roundResult.rarityTier} depth · Rank #{roundResult.entry?.rank}
                      </span>
                      <div className="font-display text-lg font-bold text-white">
                        {roundResult.entry?.text}
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-lg font-extrabold text-white">
                        +{roundResult.points} pts
                      </div>
                      <div className="text-[11px] opacity-80">
                        Depth: {roundResult.depthMeters}m
                      </div>
                    </div>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-black/35 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyanNeon-400 via-indigo-400 to-emerald-400 transition-all duration-500"
                      style={{
                        width: `${Math.max(10, Math.round((roundResult.depthMeters / 1000) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Depth Chart Reveal */}
              <div className="rounded-xl bg-[#090B11] border border-white/[0.08] p-4 flex flex-col gap-2.5">
                <div className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-[0.12em] text-slate-400">
                  <Sparkles size={13} className="text-cyanNeon-400" aria-hidden="true" />
                  <span>
                    {variant === 'deep-dive'
                      ? 'Deepest High-Value Picks on This Chart'
                      : 'Top Crowd Favorites on This Chart'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {revealRows.map((item) => {
                    const isYours =
                      roundResult !== 'skipped' && roundResult.entry?.text === item.text;
                    return (
                      <div
                        key={item.text}
                        className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                          isYours
                            ? 'bg-cyanNeon-500/15 border-cyanNeon-400/50 text-white'
                            : 'bg-white/[0.02] border-white/[0.06] text-slate-300'
                        }`}
                      >
                        <span className="truncate font-semibold">{item.text}</span>
                        <span className="font-mono text-[11px] text-cyanNeon-300 shrink-0">
                          {item.depthMeters}m · {item.points}p
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleNextRound}
                  className="px-5 py-2.5 rounded-xl tactile-play-btn text-sm font-bold text-[#041318] cursor-pointer"
                >
                  {roundIdx + 1 >= runPrompts.length ? 'See Expedition Summary' : 'Next Prompt'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
