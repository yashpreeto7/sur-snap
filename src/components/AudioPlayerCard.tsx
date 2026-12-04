import { Check, FastForward, Flame, Flag, Pause, Play, RotateCw, SkipForward, X } from 'lucide-react';
import {
  ATTEMPT_DURATIONS,
  MAX_PREVIEW_SECONDS,
  getSnippetPlaybackWindow,
  type GuessEntry,
  type RoundPhase,
} from '../types/game';

const SEGMENT_VISUAL_STOPS = [8, 18, 30, 48, 72, 100] as const;

interface AudioPlayerCardProps {
  phase: RoundPhase;
  attemptIndex: number;
  selectedStep: number;
  guesses: GuessEntry[];
  isPlaying: boolean;
  elapsedSec: number;
  playFromCheckpoint: boolean;
  hookMode: boolean;
  bufferDurationSec?: number;
  errorMessage: string | null;
  onSelectStep: (stepIdx: number) => void;
  onTogglePlay: () => void;
  onToggleCheckpoint: () => void;
  onToggleHookMode: () => void;
  onSkip: () => void;
  onGiveUp: () => void;
  onRetry: () => void;
}

function formatDurationUpper(sec: number): string {
  return sec === 1 ? '1 SECOND' : `${sec} SECONDS`;
}

export function AudioPlayerCard({
  phase,
  attemptIndex,
  selectedStep,
  guesses,
  isPlaying,
  elapsedSec,
  playFromCheckpoint,
  hookMode,
  bufferDurationSec = MAX_PREVIEW_SECONDS,
  errorMessage,
  onSelectStep,
  onTogglePlay,
  onToggleCheckpoint,
  onToggleHookMode,
  onSkip,
  onGiveUp,
  onRetry,
}: AudioPlayerCardProps) {
  const isRoundOver = phase === 'won' || phase === 'lost';
  const activeStep = isRoundOver ? ATTEMPT_DURATIONS.length - 1 : selectedStep;
  const activeStopPct = isRoundOver ? 100 : SEGMENT_VISUAL_STOPS[activeStep];
  const activeCapSec = isRoundOver
    ? MAX_PREVIEW_SECONDS
    : ATTEMPT_DURATIONS[activeStep];
  const windowInfo = isRoundOver
    ? { startSec: 0, endSec: bufferDurationSec, anchorSec: 0, durationSec: MAX_PREVIEW_SECONDS }
    : getSnippetPlaybackWindow(
        activeStep,
        playFromCheckpoint,
        hookMode ? 'hook' : 'intro',
        bufferDurationSec,
      );
  const checkpointRelStart = Math.max(
    0,
    Math.round((windowInfo.startSec - windowInfo.anchorSec) * 10) / 10,
  );
  const elapsedRel = Math.max(0, elapsedSec - windowInfo.anchorSec);

  const fraction = activeCapSec > 0 ? Math.min(1, elapsedRel / activeCapSec) : 0;
  const currentFillPct = Math.min(activeStopPct, Math.max(0, fraction * activeStopPct));
  const clampedLeft = Math.min(92, Math.max(8, activeStopPct));

  const lastWrongGuess = [...guesses]
    .reverse()
    .find((g) => g.status === 'wrong' || g.status === 'artist-match');

  return (
    <div className="flex flex-col">
      {/* Studio Deck Header & Analog VU Readout */}
      <div className="w-full max-w-[920px] mx-auto mb-4 pb-3 border-b border-brass-taupe flex flex-wrap items-center justify-between gap-3">
        <div className="font-mono text-[11px] uppercase tracking-[0.12em]">
          <span className="text-terracotta font-semibold">
            STAGE {Math.min(attemptIndex + 1, 6)} / 6
          </span>
          <span className="text-bronze mx-2">|</span>
          <span className="text-ochre">
            {phase === 'loading'
              ? 'LOADING REEL...'
              : isRoundOver
                ? '30.0S MASTER UNLOCKED'
                : `${hookMode ? 'HOOK ' : ''}${formatDurationUpper(ATTEMPT_DURATIONS[activeStep])}`}
          </span>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
          <div className={`px-2.5 py-1 border border-brass-taupe bg-espresso flex items-end gap-1 h-7 ${isPlaying ? 'is-playing' : ''}`} aria-hidden="true">
            <span className="mini-eq-bar w-1 bg-ochre h-2" style={{ animationDelay: '0s' }} />
            <span className="mini-eq-bar w-1 bg-ochre h-3.5" style={{ animationDelay: '0.15s' }} />
            <span className="mini-eq-bar w-1 bg-terracotta h-4" style={{ animationDelay: '0.28s' }} />
            <span className="mini-eq-bar w-1 bg-ochre h-2.5" style={{ animationDelay: '0.1s' }} />
            <span className="mini-eq-bar w-1 bg-ochre h-3" style={{ animationDelay: '0.22s' }} />
          </div>

          <div className="px-3 py-1 bg-espresso border border-brass-taupe">
            <span className="text-terracotta font-semibold">{elapsedRel.toFixed(1)}s</span>
            <span className="text-clay mx-1">/</span>
            <span className="text-sand">{activeCapSec}s</span>
          </div>
        </div>
      </div>

      {/* 6 SQUARE ANALOG ATTEMPT TILES ROW */}
      <div
        className="grid grid-cols-6 gap-2 sm:gap-3 w-full max-w-[920px] mx-auto mb-3"
        role="group"
        aria-label="Snippet attempts"
      >
        {ATTEMPT_DURATIONS.map((dur, idx) => {
          const guess = guesses[idx];
          const isCurrent = idx === attemptIndex && !isRoundOver;
          const isUnlocked = idx <= attemptIndex || isRoundOver;
          const isSelectedForReplay =
            !isRoundOver && idx === selectedStep && idx <= attemptIndex;

          let boxClasses = 'bg-espresso border-brass-taupe text-clay';
          let labelClasses = 'text-clay';
          let tileTitle = `${dur}s locked`;

          if (guess?.status === 'correct') {
            boxClasses = 'bg-sage/20 border-sage text-cream';
            labelClasses = 'text-sage font-bold';
            tileTitle = `Solved: ${guess.guessedTitle}`;
          } else if (guess?.status === 'artist-match') {
            boxClasses = 'bg-ochre/20 border-ochre text-ochre';
            labelClasses = 'text-ochre font-semibold';
            tileTitle = `Right artist! Guessed ${guess.guessedTitle} (${guess.guessedArtist})`;
          } else if (guess?.status === 'wrong' || guess?.status === 'skipped') {
            boxClasses = 'bg-rust/15 border-rust/60 text-rust';
            labelClasses = 'text-rust font-semibold';
            tileTitle =
              guess.status === 'skipped'
                ? `Skipped (${dur}s)`
                : `Missed: ${guess.guessedTitle} (${guess.guessedArtist})`;
          } else if (isCurrent || isSelectedForReplay) {
            boxClasses = 'bg-umber border-terracotta text-cream';
            labelClasses = 'text-terracotta font-bold';
            tileTitle = `Play ${dur}s snippet`;
          }

          return (
            <div key={dur} className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                disabled={!isUnlocked || phase === 'loading' || phase === 'error'}
                title={tileTitle}
                aria-label={tileTitle}
                onClick={() => onSelectStep(idx)}
                className={`analog-btn w-full h-[56px] sm:h-[64px] border flex flex-col items-center justify-center relative ${boxClasses} ${
                  isUnlocked && phase !== 'loading' && phase !== 'error'
                    ? 'cursor-pointer hover:border-ochre'
                    : 'cursor-default'
                } ${isCurrent && isPlaying ? 'is-playing' : ''}`}
              >
                {guess?.status === 'correct' ? (
                  <Check size={18} strokeWidth={2.5} aria-hidden="true" />
                ) : guess?.status === 'artist-match' ? (
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-ochre/15 border border-ochre/50 text-ochre">
                    Artist
                  </span>
                ) : guess?.status === 'wrong' || guess?.status === 'skipped' ? (
                  <X size={16} strokeWidth={2.4} aria-hidden="true" />
                ) : isCurrent || isSelectedForReplay ? (
                  <div className="flex items-end gap-[3px] h-4 text-ochre" aria-hidden="true">
                    <span className="mini-eq-bar w-[3px] h-2.5 bg-current" style={{ animationDelay: '0s' }} />
                    <span className="mini-eq-bar w-[3px] h-4 bg-current" style={{ animationDelay: '0.2s' }} />
                    <span className="mini-eq-bar w-[3px] h-3 bg-current" style={{ animationDelay: '0.1s' }} />
                  </div>
                ) : null}
              </button>
              <span className={`font-mono text-[11px] tabular-nums ${labelClasses}`}>
                {dur}s
              </span>
            </div>
          );
        })}
      </div>

      {/* Subtle Feedback Strip */}
      {!isRoundOver && lastWrongGuess && (
        <p className="text-center font-mono text-xs mb-2">
          {lastWrongGuess.status === 'artist-match' ? (
            <span className="text-ochre">
              Right artist: <strong>{lastWrongGuess.guessedTitle}</strong> ({lastWrongGuess.guessedArtist})
            </span>
          ) : (
            <span className="text-sand">
              Missed: <span className="text-rust">{lastWrongGuess.guessedTitle}</span> ({lastWrongGuess.guessedArtist})
            </span>
          )}
        </p>
      )}

      {/* PROPORTIONAL TIMELINE RULER */}
      <div className="w-full max-w-[920px] mx-auto mb-5">
        <div className="relative h-6 mb-0.5">
          <div
            style={{ left: `${clampedLeft}%` }}
            className="absolute bottom-0 -translate-x-1/2 transition-all duration-300 ease-out flex flex-col items-center pointer-events-none"
          >
            <div className="px-2 py-0.5 bg-espresso border border-bronze whitespace-nowrap">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-ochre">
                {phase === 'loading'
                  ? 'LOADING...'
                  : isRoundOver
                    ? '30S PREVIEW'
                    : checkpointRelStart > 0
                      ? `${hookMode ? 'HOOK ' : ''}${checkpointRelStart}S -> ${ATTEMPT_DURATIONS[activeStep]}S`
                      : `${hookMode ? 'HOOK: ' : ''}${formatDurationUpper(ATTEMPT_DURATIONS[activeStep])}`}
              </span>
            </div>
          </div>
        </div>

        <div
          className="relative h-2.5 w-full bg-espresso border border-brass-taupe overflow-hidden flex"
          aria-hidden="true"
        >
          <div
            style={{ width: `${activeStopPct}%` }}
            className="absolute inset-y-0 left-0 bg-umber transition-all duration-300"
          />
          <div
            style={{ width: `${currentFillPct}%` }}
            className="absolute inset-y-0 left-0 bg-terracotta"
          />
          {SEGMENT_VISUAL_STOPS.slice(0, 5).map((pct) => (
            <div
              key={pct}
              style={{ left: `${pct}%` }}
              className="absolute inset-y-0 w-px bg-bronze z-10"
            />
          ))}
        </div>
      </div>

      {/* ERROR STATE OR ANALOG TRANSPORT CONTROLS */}
      {phase === 'error' ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 mb-4 text-center"
        >
          <p className="text-xs sm:text-sm text-rust">
            {errorMessage ?? 'Could not load this audio preview.'}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="analog-btn px-4 py-2.5 bg-umber hover:bg-brass-taupe border border-bronze text-cream text-xs font-mono uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCw size={14} aria-hidden="true" />
            <span>Try Another Track</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5 mb-5">
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={phase === 'loading'}
            aria-label={
              phase === 'loading'
                ? 'Loading audio preview'
                : isPlaying
                  ? 'Stop playback'
                  : `Play ${activeCapSec} second clip`
            }
            className="analog-btn w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-terracotta hover:bg-terracotta-warm text-cream border border-cream/75 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-wait"
          >
            {phase === 'loading' ? (
              <span
                className="w-5 h-5 rounded-full border-2 border-cream/30 border-t-cream animate-spin"
                aria-hidden="true"
              />
            ) : isPlaying ? (
              <Pause size={22} fill="currentColor" aria-hidden="true" />
            ) : (
              <Play size={22} fill="currentColor" className="ml-0.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            disabled={isRoundOver || phase === 'loading'}
            onClick={onSkip}
            className="analog-btn h-11 px-4 bg-umber hover:bg-brass-taupe border border-bronze hover:border-ochre text-cream font-mono text-xs font-semibold uppercase tracking-[0.07em] inline-flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span>Skip</span>
            <span className="px-1.5 py-0.5 bg-espresso border border-brass-taupe text-ochre">
              {isRoundOver
                ? 'Done'
                : attemptIndex < ATTEMPT_DURATIONS.length - 1
                  ? `+${ATTEMPT_DURATIONS[attemptIndex + 1]}s`
                  : 'Last'}
            </span>
            <SkipForward size={14} aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-pressed={playFromCheckpoint}
            disabled={isRoundOver || phase === 'loading'}
            onClick={onToggleCheckpoint}
            title={
              playFromCheckpoint
                ? 'Currently playing only from previous checkpoint. Click to start from clip beginning.'
                : 'Currently playing from clip beginning. Click to jump straight to new checkpoint audio.'
            }
            className={`analog-btn h-11 px-3.5 border font-mono text-xs uppercase tracking-[0.06em] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              playFromCheckpoint
                ? 'bg-umber border-ochre text-ochre font-semibold'
                : 'bg-espresso hover:bg-umber border-brass-taupe text-sand hover:text-cream'
            }`}
          >
            <FastForward size={13} aria-hidden="true" />
            <span>
              {playFromCheckpoint
                ? checkpointRelStart > 0
                  ? `From +${checkpointRelStart}s`
                  : 'Checkpoint'
                : hookMode
                  ? 'From Hook'
                  : 'From 0s'}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={hookMode}
            disabled={isRoundOver || phase === 'loading'}
            onClick={onToggleHookMode}
            title={
              hookMode
                ? 'Hook Mode: playing snippets from the chorus/middle (~14s). Click for Song Intro.'
                : 'Intro Mode: playing from 0s. Click to jump straight to the mid-track Hook/Chorus.'
            }
            className={`analog-btn h-11 px-3.5 border font-mono text-xs uppercase tracking-[0.06em] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              hookMode
                ? 'bg-umber border-terracotta text-terracotta-warm font-semibold'
                : 'bg-espresso hover:bg-umber border-brass-taupe text-sand hover:text-cream'
            }`}
          >
            <Flame size={13} aria-hidden="true" />
            <span>{hookMode ? 'Hook ~14s' : 'Intro'}</span>
          </button>

          <button
            type="button"
            disabled={isRoundOver || phase === 'loading'}
            onClick={onGiveUp}
            title="Reveal current track"
            className="analog-btn h-11 px-4 bg-espresso hover:bg-umber border border-brass-taupe hover:border-rust text-sand hover:text-rust font-mono text-xs uppercase tracking-[0.07em] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Flag size={13} aria-hidden="true" />
            <span>Give Up</span>
          </button>
        </div>
      )}
    </div>
  );
}
