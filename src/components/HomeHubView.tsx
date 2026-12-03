import {
  Anchor,
  ArrowRight,
  CalendarClock,
  Disc3,
  Film,
  Grid2X2,
  Mic2,
  Radio,
  Scale,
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
  deepDiveBestScore: number;
  scaleBestStreak: number;
  connectionsCleared: number;
  emojiBestScore: number;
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
  deepDiveBestScore,
  scaleBestStreak,
  connectionsCleared,
  emojiBestScore,
  onLaunchMode,
}: HomeHubViewProps) {
  const totalSongs = BUILTIN_PACK_COUNTS['all-india'];

  return (
    <div className="w-full max-w-[1160px] mx-auto py-2 flex flex-col gap-7">
      {/* Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-br from-cyanNeon-500/[0.12] via-[#111726]/90 to-[#0B0F19]/95 border border-cyanNeon-400/25 p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-xl">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-cyanNeon-500/15 border border-cyanNeon-400/35 text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-cyanNeon-300 mb-3">
            <Sparkles size={13} aria-hidden="true" />
            <span>SurSnap Arcade · Music, Trivia &amp; Brain Games</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
            Play <span className="text-cyanNeon-300">8 Games</span> — Music Snap, Live Rooms &amp; Daily Arcade
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-2.5 leading-relaxed">
            Zero login. Jump into 0.1-second Indian music challenges, Krillion-style Deep Dive rare trivia with friends, same-unit Higher/Lower duels, 4x4 Desi Connections, and Cinema Emoji sprints.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 shrink-0">
          <div className="rounded-xl bg-[#090C14]/90 border border-white/[0.08] px-3.5 py-3 text-center">
            <div className="font-mono text-lg sm:text-xl font-bold text-cyanNeon-300">
              {totalSongs.toLocaleString()}
            </div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mt-0.5">
              Verified Songs
            </div>
          </div>
          <div className="rounded-xl bg-[#090C14]/90 border border-white/[0.08] px-3.5 py-3 text-center">
            <div className="font-mono text-lg sm:text-xl font-bold text-white">
              {CATEGORIES.length - 1 + customPackCount}
            </div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mt-0.5">
              Music Packs
            </div>
          </div>
          <div className="rounded-xl bg-[#090C14]/90 border border-white/[0.08] px-3.5 py-3 text-center">
            <div className="font-mono text-lg sm:text-xl font-bold text-amber-300">
              8
            </div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mt-0.5">
              Arcade Games
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 1: MUSIC GAMES */}
      <section aria-labelledby="section-music-games" className="flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="section-music-games"
            className="text-xs font-mono font-bold uppercase tracking-[0.14em] text-cyanNeon-300"
          >
            01 · Music Ear &amp; Rhythm Games
          </h2>
          <span className="text-[11px] text-slate-500">Solo + Live Multiplayer</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 0.1s Song Snap */}
          <article className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.09] hover:border-cyanNeon-400/45 transition p-5 flex flex-col justify-between gap-4 shadow-lg">
            <header className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-cyanNeon-500/20 border border-cyanNeon-400/45 flex items-center justify-center text-cyanNeon-300 shrink-0">
                  <Radio size={20} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    0.1s Song Snap
                  </h3>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-cyanNeon-300">
                    Solo Flagship · {stats.points > 0 ? `${stats.points} pts` : 'Intro or Hook'}
                  </p>
                </div>
              </div>
              {stats.bestStreak > 0 && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/10 text-slate-300">
                  Streak: {stats.bestStreak}
                </span>
              )}
            </header>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Start at 0.1 seconds from Intro or Hook/Chorus, mix multiple regional packs together, or import custom Apple Music, Spotify, and YouTube playlists.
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

          {/* Live Multiplayer Rooms */}
          <article className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.09] hover:border-emerald-400/45 transition p-5 flex flex-col justify-between gap-4 shadow-lg">
            <header className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                  <Users size={20} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Live Party Rooms
                  </h3>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-300">
                    Up to 12 Players · 6 Room Modes
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-400/30 text-emerald-300">
                Teams / FFA
              </span>
            </header>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Classic Sync, Speed Race, Buzz-In, Artist Blitz, Song Timeline, and Deep Dive (Krillion) — with Team Cyan vs Team Amber, Hook starts, and public lobbies.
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

          {/* Song Timeline */}
          <article className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.09] hover:border-amber-400/45 transition p-5 flex flex-col justify-between gap-4 shadow-lg">
            <header className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
                  <CalendarClock size={20} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Song Timeline
                  </h3>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-amber-300">
                    Chronology Mode · 3 Lives
                  </p>
                </div>
              </div>
              {timelineBestScore > 0 && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-amber-200 inline-flex items-center gap-1">
                  <Trophy size={11} aria-hidden="true" />
                  <span>{timelineBestScore}</span>
                </span>
              )}
            </header>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Place blind previews Before, Between, or After tracks on your chronological board across 3,500+ release-year-verified songs.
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

          {/* Artist Blitz */}
          <article className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.09] hover:border-fuchsia-400/45 transition p-5 flex flex-col justify-between gap-4 shadow-lg">
            <header className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl bg-fuchsia-500/15 border border-fuchsia-400/40 flex items-center justify-center text-fuchsia-300 shrink-0">
                  <Mic2 size={20} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Artist Blitz
                  </h3>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-fuchsia-300">
                    8-Round 4-Choice Sprint
                  </p>
                </div>
              </div>
              {artistBestScore > 0 && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-fuchsia-500/15 border border-fuchsia-400/35 text-fuchsia-200 inline-flex items-center gap-1">
                  <Trophy size={11} aria-hidden="true" />
                  <span>{artistBestScore}</span>
                </span>
              )}
            </header>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Rapid 3-second intro or hook clips — tap the right Indian artist from 4 non-overlapping options for streak bonus points.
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

        {/* Instant Featured Mix Shortcuts */}
        <div className="rounded-2xl bg-[#0D111A]/90 border border-white/[0.07] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-mono font-bold uppercase tracking-[0.12em] text-slate-400 flex items-center gap-2">
            <Disc3 size={14} className="text-cyanNeon-400" aria-hidden="true" />
            <span>Quick-Launch Mixes in Solo Snap</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_MIXES.map((mix) => (
              <button
                key={mix.label}
                type="button"
                onClick={() => onLaunchMode('solo', mix.packIds)}
                className="px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-cyanNeon-500/15 border border-white/10 hover:border-cyanNeon-400/45 text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <span>{mix.label}</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-cyanNeon-300">
                  {mix.tag}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 2: PARTY TRIVIA (KRILLION-STYLE) */}
      <section aria-labelledby="section-party-trivia" className="flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="section-party-trivia"
            className="text-xs font-mono font-bold uppercase tracking-[0.14em] text-indigo-300"
          >
            02 · Trivia &amp; Mind Games (Krillion Edition)
          </h2>
          <span className="text-[11px] text-slate-500">Outthink the crowd</span>
        </div>

        <article className="rounded-2xl bg-gradient-to-br from-indigo-500/[0.12] via-[#0E121C]/95 to-[#0A0D16] border border-indigo-400/35 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-lg">
          <div className="flex flex-col gap-2 max-w-2xl">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-xl bg-indigo-500/20 border border-indigo-400/45 flex items-center justify-center text-indigo-300 shrink-0">
                <Anchor size={20} aria-hidden="true" />
              </span>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display text-xl font-bold text-white">
                    Deep Dive Trivia (Krillion)
                  </h3>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-200">
                    NEW · Solo + Live Collision Mode
                  </span>
                  {deepDiveBestScore > 0 && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-amber-300 inline-flex items-center gap-1">
                      <Trophy size={11} aria-hidden="true" />
                      <span>Best: {deepDiveBestScore}</span>
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
                  Think deeper than the obvious! Every valid answer maps to an ocean depth from 100m to 1,000m — rarer answers score huge, or flip to Crowd Pleaser to chase the #1 pick. In Live Rooms, picking the same answer as a friend triggers a 50% Crowd Penalty.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onLaunchMode('deep-dive')}
              className="px-5 py-2.5 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/50 text-xs sm:text-sm font-bold text-indigo-100 inline-flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>Play Solo Dive</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onLaunchMode('multiplayer')}
              className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs sm:text-sm font-semibold text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Users size={14} aria-hidden="true" />
              <span>Live Party Mode</span>
            </button>
          </div>
        </article>
      </section>

      {/* SECTION 3: PUZZLES & ESTIMATION DUELS */}
      <section aria-labelledby="section-puzzles-duels" className="flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="section-puzzles-duels"
            className="text-xs font-mono font-bold uppercase tracking-[0.14em] text-amber-300"
          >
            03 · Puzzles &amp; Estimation Duels
          </h2>
          <span className="text-[11px] text-slate-500">Quick-fire brain challenges</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Scale Duel */}
          <article className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.09] hover:border-amber-400/45 transition p-5 flex flex-col justify-between gap-4 shadow-lg">
            <header className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
                  <Scale size={18} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold text-white">Scale Duel</h3>
                  <p className="text-[10px] font-mono uppercase text-amber-300">
                    Higher or Lower
                  </p>
                </div>
              </div>
              {scaleBestStreak > 0 && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-amber-200">
                  Best: {scaleBestStreak}
                </span>
              )}
            </header>

            <p className="text-xs text-slate-300 leading-relaxed">
              Same-unit fact battles across Indian cricket runs, box office hits, monument heights, and city populations.
            </p>

            <footer>
              <button
                type="button"
                onClick={() => onLaunchMode('scale-duel')}
                className="w-full py-2 px-3.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/45 text-xs font-bold text-amber-100 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <span>Play Scale Duel</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </footer>
          </article>

          {/* 4x4 Word Connections */}
          <article className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.09] hover:border-emerald-400/45 transition p-5 flex flex-col justify-between gap-4 shadow-lg">
            <header className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                  <Grid2X2 size={18} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    4x4 Connections
                  </h3>
                  <p className="text-[10px] font-mono uppercase text-emerald-300">
                    16 Handcrafted Boards
                  </p>
                </div>
              </div>
              {connectionsCleared > 0 && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-200">
                  {connectionsCleared} Cleared
                </span>
              )}
            </header>

            <p className="text-xs text-slate-300 leading-relaxed">
              Find 4 hidden groups of 4 connected words across Bollywood, cricket, street food, DHH, and nostalgia before losing 4 lives.
            </p>

            <footer>
              <button
                type="button"
                onClick={() => onLaunchMode('connections')}
                className="w-full py-2 px-3.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-xs font-bold text-emerald-100 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <span>Solve 4x4 Grid</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </footer>
          </article>

          {/* Cinema Emoji Quiz */}
          <article className="rounded-2xl bg-[#0E121C]/95 border border-white/[0.09] hover:border-rose-400/45 transition p-5 flex flex-col justify-between gap-4 shadow-lg">
            <header className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-400/40 flex items-center justify-center text-rose-300 shrink-0">
                  <Film size={18} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Cinema Emoji Quiz
                  </h3>
                  <p className="text-[10px] font-mono uppercase text-rose-300">
                    40 Films · Progressive Hints
                  </p>
                </div>
              </div>
              {emojiBestScore > 0 && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-400/30 text-rose-200">
                  Best: {emojiBestScore}
                </span>
              )}
            </header>

            <p className="text-xs text-slate-300 leading-relaxed">
              Decode iconic Hindi and pan-Indian films from visual emoji clues, unlocking optional Release Year and Plot hints on tough frames.
            </p>

            <footer>
              <button
                type="button"
                onClick={() => onLaunchMode('emoji-movies')}
                className="w-full py-2 px-3.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/45 text-xs font-bold text-rose-100 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <span>Play Emoji Quiz</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </footer>
          </article>
        </div>
      </section>
    </div>
  );
}
