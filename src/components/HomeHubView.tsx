import {
  ArrowRight,
  CalendarClock,
  Disc3,
  Mic2,
  Radio,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { BUILTIN_PACK_COUNTS, CATEGORIES } from '../data/categories';
import type { AppMode, SessionStats } from '../types/game';

interface HomeHubViewProps {
  stats: SessionStats;
  customPackCount: number;
  timelineBestScore: number;
  artistBestScore: number;
  onLaunchMode: (mode: AppMode, presetPackIds?: string[]) => void;
}

const QUICK_MIXES: Array<{ label: string; tag: string; packIds: string[] }> = [
  { label: 'Desi Pop + Punjabi', tag: 'Party Mix', packIds: ['desi-pop', 'punjabi'] },
  { label: '90s & 2000s Classics', tag: 'Nostalgia', packIds: ['bollywood-classics', 'old-is-gold'] },
  { label: 'Desi Hip Hop', tag: 'DHH', packIds: ['dhh-indie'] },
  { label: 'Modern Bollywood', tag: '2010–Now', packIds: ['modern-bollywood'] },
];

export function HomeHubView({
  stats,
  customPackCount,
  timelineBestScore,
  artistBestScore,
  onLaunchMode,
}: HomeHubViewProps) {
  const totalSongs = BUILTIN_PACK_COUNTS['all-india'];

  return (
    <div className="w-full max-w-[1140px] mx-auto py-2 flex flex-col gap-6">
      {/* Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-br from-cyanNeon-500/[0.12] via-[#111726]/90 to-[#0B0F19]/95 border border-cyanNeon-400/25 p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-xl">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-cyanNeon-500/15 border border-cyanNeon-400/35 text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-cyanNeon-300 mb-3">
            <Sparkles size={13} aria-hidden="true" />
            <span>Indian Music Arcade · Zero Login</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
            Test Your Indian Music Ear in <span className="text-cyanNeon-300">0.1 Seconds</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-2.5 leading-relaxed">
            Play solo ear challenges, race friends in live Buzz-In rooms, sort iconic tracks onto a chronological timeline, or blitz 4-choice artist trivia across {totalSongs.toLocaleString()} curated tracks.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 shrink-0">
          <div className="rounded-xl bg-[#090C14]/90 border border-white/[0.08] px-3.5 py-3 text-center">
            <div className="font-mono text-lg sm:text-xl font-bold text-cyanNeon-300">
              {totalSongs.toLocaleString()}
            </div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mt-0.5">
              Verified Hits
            </div>
          </div>
          <div className="rounded-xl bg-[#090C14]/90 border border-white/[0.08] px-3.5 py-3 text-center">
            <div className="font-mono text-lg sm:text-xl font-bold text-white">
              {CATEGORIES.length - 1 + customPackCount}
            </div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mt-0.5">
              Mixable Packs
            </div>
          </div>
          <div className="rounded-xl bg-[#090C14]/90 border border-white/[0.08] px-3.5 py-3 text-center">
            <div className="font-mono text-lg sm:text-xl font-bold text-amber-300">
              4
            </div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mt-0.5">
              Game Modes
            </div>
          </div>
        </div>
      </section>

      {/* Main 4-Game Grid */}
      <section aria-label="Choose a Game">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 1. 0.1s Song Snap */}
          <article className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.09] hover:border-cyanNeon-400/45 transition p-5 flex flex-col justify-between gap-4 shadow-lg">
            <header className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-cyanNeon-500/20 border border-cyanNeon-400/45 flex items-center justify-center text-cyanNeon-300 shrink-0">
                  <Radio size={20} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    0.1s Song Snap
                  </h2>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-cyanNeon-300">
                    Solo Flagship · {stats.points > 0 ? `${stats.points} pts` : '6 Snippets'}
                  </p>
                </div>
              </div>
              {stats.bestStreak > 0 && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/10 text-slate-300">
                  Best Streak: {stats.bestStreak}
                </span>
              )}
            </header>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Start at a 0.1-second micro-snippet and unlock up to 30s. Mix multiple packs together or import Apple Music, Spotify, and YouTube playlists.
            </p>

            <footer>
              <button
                type="button"
                onClick={() => onLaunchMode('solo')}
                className="w-full py-2.5 px-4 rounded-xl tactile-play-btn text-xs sm:text-sm font-bold text-[#041318] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Play Solo Snap</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </footer>
          </article>

          {/* 2. Live Multiplayer Rooms */}
          <article className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.09] hover:border-cyanNeon-400/45 transition p-5 flex flex-col justify-between gap-4 shadow-lg">
            <header className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                  <Users size={20} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Live Multiplayer Rooms
                  </h2>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-300">
                    Up to 12 Players · Buzz-In &amp; Sync
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-400/30 text-emerald-300">
                Public / Private
              </span>
            </header>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Battle friends in Classic Sync, Speed Race, or high-stakes Buzz-In with invite links, open public lobbies, host force-skip, and mixed packs.
            </p>

            <footer>
              <button
                type="button"
                onClick={() => onLaunchMode('multiplayer')}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-xs sm:text-sm font-bold text-emerald-100 inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <span>Enter Live Lobby</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </footer>
          </article>

          {/* 3. Song Timeline */}
          <article className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.09] hover:border-amber-400/45 transition p-5 flex flex-col justify-between gap-4 shadow-lg">
            <header className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
                  <CalendarClock size={20} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Song Timeline
                  </h2>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-amber-300">
                    Chronology Mode · 3 Lives
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-amber-200 inline-flex items-center gap-1">
                {timelineBestScore > 0 ? (
                  <>
                    <Trophy size={11} aria-hidden="true" />
                    <span>Best: {timelineBestScore}</span>
                  </>
                ) : (
                  <span>NEW</span>
                )}
              </span>
            </header>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Hear a blind preview and slot it Before, Between, or After songs already on your chronological timeline across 3,500+ era-verified tracks.
            </p>

            <footer>
              <button
                type="button"
                onClick={() => onLaunchMode('timeline')}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/45 text-xs sm:text-sm font-bold text-amber-100 inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <span>Play Song Timeline</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </footer>
          </article>

          {/* 4. Artist Blitz */}
          <article className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.09] hover:border-fuchsia-400/45 transition p-5 flex flex-col justify-between gap-4 shadow-lg">
            <header className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-fuchsia-500/15 border border-fuchsia-400/40 flex items-center justify-center text-fuchsia-300 shrink-0">
                  <Mic2 size={20} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Artist Blitz
                  </h2>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-fuchsia-300">
                    8-Round 4-Choice Sprint
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-fuchsia-500/15 border border-fuchsia-400/35 text-fuchsia-200 inline-flex items-center gap-1">
                {artistBestScore > 0 ? (
                  <>
                    <Trophy size={11} aria-hidden="true" />
                    <span>Best: {artistBestScore}</span>
                  </>
                ) : (
                  <span>NEW</span>
                )}
              </span>
            </header>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              No typing needed — catch the voice or beat in a 3-second clip and pick the right Indian artist from 4 non-overlapping choices for streak points.
            </p>

            <footer>
              <button
                type="button"
                onClick={() => onLaunchMode('artist-snap')}
                className="w-full py-2.5 px-4 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/45 text-xs sm:text-sm font-bold text-fuchsia-100 inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <span>Play Artist Blitz</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </footer>
          </article>
        </div>
      </section>

      {/* Instant Featured Mix Shortcuts */}
      <section className="rounded-2xl bg-[#0D111A]/90 border border-white/[0.07] p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-mono font-bold uppercase tracking-[0.14em] text-slate-400 flex items-center gap-2">
            <Disc3 size={14} className="text-cyanNeon-400" aria-hidden="true" />
            <span>Quick-Launch Mixes in Solo Snap</span>
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {QUICK_MIXES.map((mix) => (
            <button
              key={mix.label}
              type="button"
              onClick={() => onLaunchMode('solo', mix.packIds)}
              className="px-3.5 py-2 min-h-[40px] rounded-xl bg-white/[0.04] hover:bg-cyanNeon-500/15 border border-white/10 hover:border-cyanNeon-400/45 text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-2 transition cursor-pointer"
            >
              <span>{mix.label}</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-cyanNeon-300">
                {mix.tag}
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

