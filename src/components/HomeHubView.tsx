import { ArrowRight, Play, Users } from 'lucide-react';
import { BUILTIN_PACK_COUNTS, CATEGORIES } from '../data/categories';
import type { AppMode, SessionStats } from '../types/game';

interface HomeHubViewProps {
  stats: SessionStats;
  customPackCount: number;
  timelineBestScore: number;
  artistBestScore: number;
  scaleBestStreak: number;
  emojiBestScore: number;
  onLaunchMode: (mode: AppMode, presetPackIds?: string[]) => void;
}

const QUICK_MIXES: Array<{ label: string; tag: string; packIds: string[] }> = [
  { label: 'Desi Pop + Punjabi', tag: 'Party', packIds: ['desi-pop', 'punjabi'] },
  { label: '90s & 2000s Classics', tag: 'Retro', packIds: ['bollywood-classics', 'old-is-gold'] },
  { label: 'Global + Desi Mix', tag: 'Mixed', packIds: ['foreign-hits', 'modern-bollywood', 'desi-pop'] },
  { label: 'Foreign Hits', tag: 'Global', packIds: ['foreign-hits'] },
  { label: 'Desi Hip Hop', tag: 'DHH', packIds: ['dhh-indie'] },
];

export function HomeHubView({
  stats,
  customPackCount,
  timelineBestScore,
  artistBestScore,
  scaleBestStreak,
  emojiBestScore,
  onLaunchMode,
}: HomeHubViewProps) {
  const totalSongs = BUILTIN_PACK_COUNTS['all-india'];
  const totalPacks = CATEGORIES.length - 1 + customPackCount;

  const musicGames: Array<{
    num: string;
    id: AppMode;
    tag: string;
    title: string;
    desc: string;
    accent: 'terracotta' | 'ochre';
    statLabel: string | null;
  }> = [
    {
      num: '01',
      id: 'solo',
      tag: 'Solo Ear',
      title: '0.1s Song Snap',
      desc: 'Unveil 6 progressive audio slices from Intro or Hook across curated Desi and Global packs.',
      accent: 'terracotta',
      statLabel: stats.bestStreak > 0 ? `Streak ${stats.bestStreak}` : null,
    },
    {
      num: '02',
      id: 'timeline',
      tag: 'Chronology',
      title: 'Song Timeline',
      desc: 'Hear blind previews and place each track onto your release-year timeline strip.',
      accent: 'ochre',
      statLabel: timelineBestScore > 0 ? `Best ${timelineBestScore}` : null,
    },
    {
      num: '03',
      id: 'artist-snap',
      tag: 'Rapid 4-Choice',
      title: 'Artist Blitz',
      desc: 'Catch the voice in 3 seconds and pick the matching artist under pressure.',
      accent: 'terracotta',
      statLabel: artistBestScore > 0 ? `Best ${artistBestScore}` : null,
    },
  ];

  const arcadeGames: Array<{
    num: string;
    id: AppMode;
    tag: string;
    title: string;
    desc: string;
    accent: 'terracotta' | 'ochre';
    statLabel: string | null;
  }> = [
    {
      num: '04',
      id: 'save-one',
      tag: '1980-2025 · Theme Audio',
      title: 'Save One',
      desc: 'Save 1 game, movie, show, anime, or song per year across decades and settle the Deathmatch bracket.',
      accent: 'terracotta',
      statLabel: '8 Decks',
    },
    {
      num: '05',
      id: 'scale-duel',
      tag: '249 Countries Live',
      title: 'Scale Duel',
      desc: 'Compare population, land area, and land borders across 249 nations in real time.',
      accent: 'ochre',
      statLabel: scaleBestStreak > 0 ? `Best ${scaleBestStreak}` : 'Live API',
    },
    {
      num: '06',
      id: 'emoji-movies',
      tag: '136 Films',
      title: 'Cinema Emoji Quiz',
      desc: 'Decode Bollywood, Pan-Indian, and Hollywood titles from visual emoji clues.',
      accent: 'terracotta',
      statLabel: emojiBestScore > 0 ? `Best ${emojiBestScore}` : '4 Decks',
    },
  ];

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col gap-7">
      {/* HERO: Studio Introduction + Prominent Live Rooms & Solo CTAs */}
      <section className="grid grid-cols-1 lg:grid-cols-12 border border-brass-taupe bg-mahogany">
        <div className="lg:col-span-7 p-6 sm:p-9 border-b lg:border-b-0 lg:border-r border-brass-taupe studio-linen-bg flex flex-col justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 border border-bronze bg-espresso font-mono text-[10px] uppercase tracking-[0.14em] text-ochre">
              <span className="w-1.5 h-1.5 bg-ochre" />
              PLAYDAILY STUDIO / MUSIC &amp; ARCADE
            </div>

            <h1 className="font-display font-semibold text-3xl sm:text-5xl leading-[1.08] tracking-tight text-cream mt-5">
              Name the song, film, and year in seconds.
            </h1>

            <p className="mt-4 text-sm sm:text-base text-sand leading-relaxed max-w-2xl">
              Jump solo into 0.1s audio rounds, host 12-player Live Party Rooms with friends, or save your all-time favorites across games, cinema, TV, and music.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onLaunchMode('multiplayer')}
              className="analog-btn px-5 py-3 bg-terracotta hover:bg-terracotta-warm border border-terracotta text-espresso font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <Users size={16} aria-hidden="true" />
              <span>Open Live Rooms</span>
            </button>
            <button
              type="button"
              onClick={() => onLaunchMode('solo')}
              className="analog-btn px-5 py-3 bg-espresso hover:bg-umber border border-bronze hover:border-ochre text-cream font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <Play size={15} fill="currentColor" aria-hidden="true" />
              <span>Play 0.1s Snap</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-5 bg-espresso/40">
          <div className="grid grid-cols-2 gap-3.5 font-mono">
            <div className="p-3.5 border border-brass-taupe bg-espresso">
              <div className="text-[10px] uppercase tracking-[0.12em] text-clay">SONGS CATALOG</div>
              <div className="text-sm font-semibold text-ochre mt-1 tabular-nums">
                {totalSongs.toLocaleString()} TRACKS
              </div>
              <div className="text-[10px] text-sand mt-0.5">{totalPacks} Playable Packs</div>
            </div>
            <div className="p-3.5 border border-brass-taupe bg-espresso">
              <div className="text-[10px] uppercase tracking-[0.12em] text-clay">ARCADE ARCHIVE</div>
              <div className="text-sm font-semibold text-cream mt-1 tabular-nums">
                1980-2025 / 8 DECKS
              </div>
              <div className="text-[10px] text-sand mt-0.5">249 Nations · 136 Films</div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-clay">
              QUICK MIX LAUNCHER (0.1S SNAP)
            </div>
            <div className="flex flex-wrap gap-2">
              {QUICK_MIXES.map((mix) => (
                <button
                  key={mix.label}
                  type="button"
                  onClick={() => onLaunchMode('solo', mix.packIds)}
                  className="analog-btn px-2.5 py-1.5 border border-brass-taupe hover:border-terracotta bg-espresso hover:bg-umber text-xs font-medium text-cream inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{mix.label}</span>
                  <span className="font-mono text-[10px] uppercase text-ochre">{mix.tag}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 01: LIVE PARTY ROOMS (Multiplayer Showcase) */}
      <section id="live-section" aria-labelledby="home-live-heading" className="scroll-mt-20">
        <div className="flex items-center justify-between pb-2.5 border-b border-brass-taupe mb-3.5 font-mono text-[11px] uppercase tracking-[0.12em]">
          <h2 id="home-live-heading" className="text-ochre font-bold flex items-center gap-2">
            <Users size={14} aria-hidden="true" />
            <span>LIVE PARTY ROOMS (MULTIPLAYER)</span>
          </h2>
          <span className="text-sand">UP TO 12 PLAYERS · PUBLIC OR INVITE</span>
        </div>

        <button
          type="button"
          onClick={() => onLaunchMode('multiplayer')}
          className="analog-btn w-full text-left border border-bronze hover:border-terracotta bg-mahogany hover:bg-umber p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer"
        >
          <div className="flex flex-col gap-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ochre">
              <span>LIVE ROOMS LOBBY</span>
              <span className="text-bronze">/</span>
              <span className="text-sand">7 MULTIPLAYER MODES</span>
            </div>
            <h3 className="font-display font-semibold text-2xl sm:text-3xl text-cream">
              Play Live with Friends Across Music &amp; Arcade
            </h3>
            <p className="text-xs sm:text-sm text-sand leading-relaxed">
              Host private 4-letter rooms or join Open Public Lobbies for Classic Sync, Speed Race, Buzz-In, Artist Blitz, Song Timeline, Scale Duel Live, and Cinema Emoji Live.
            </p>
          </div>
          <span className="px-5 py-3 rounded-sm bg-terracotta text-espresso font-mono text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 shrink-0 self-start md:self-center">
            <span>Enter Live Lobby</span>
            <ArrowRight size={15} aria-hidden="true" />
          </span>
        </button>
      </section>

      {/* SECTION 02: MUSIC STUDIO */}
      <section id="music-section" aria-labelledby="home-music-heading" className="scroll-mt-20">
        <div className="flex items-center justify-between pb-2.5 border-b border-brass-taupe mb-3.5 font-mono text-[11px] uppercase tracking-[0.12em]">
          <h2 id="home-music-heading" className="text-terracotta-warm font-bold">
            MUSIC STUDIO (10,095 TRACKS)
          </h2>
          <span className="text-sand">03 MUSIC MODES</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {musicGames.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onLaunchMode(g.id)}
              className={`analog-btn group text-left p-5 border border-brass-taupe bg-mahogany hover:bg-umber flex flex-col justify-between gap-4 cursor-pointer ${
                g.accent === 'terracotta' ? 'hover:border-terracotta' : 'hover:border-ochre'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em]">
                <span className={`font-semibold ${g.accent === 'terracotta' ? 'text-terracotta' : 'text-ochre'}`}>
                  {g.num} / {g.tag}
                </span>
                {g.statLabel ? (
                  <span className="px-1.5 py-0.5 border border-bronze bg-espresso text-sand">
                    {g.statLabel}
                  </span>
                ) : (
                  <span className="text-sand group-hover:text-cream transition-colors">Play &rarr;</span>
                )}
              </div>
              <div>
                <h3 className="font-display font-semibold text-xl sm:text-2xl text-cream">{g.title}</h3>
                <p className="text-xs text-sand mt-1.5 leading-relaxed">{g.desc}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* SECTION 03: ARCADE */}
      <section id="arcade-section" aria-labelledby="home-arcade-heading" className="scroll-mt-20">
        <div className="flex items-center justify-between pb-2.5 border-b border-brass-taupe mb-3.5 font-mono text-[11px] uppercase tracking-[0.12em]">
          <h2 id="home-arcade-heading" className="text-ochre font-bold">
            ARCADE &amp; DAILY GAMES
          </h2>
          <span className="text-sand">03 ARCADE MODES</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {arcadeGames.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onLaunchMode(g.id)}
              className={`analog-btn group text-left p-5 border border-brass-taupe bg-mahogany hover:bg-umber flex flex-col justify-between gap-4 cursor-pointer ${
                g.accent === 'terracotta' ? 'hover:border-terracotta' : 'hover:border-ochre'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em]">
                <span className={`font-semibold ${g.accent === 'terracotta' ? 'text-terracotta' : 'text-ochre'}`}>
                  {g.num} / {g.tag}
                </span>
                {g.statLabel ? (
                  <span className="px-1.5 py-0.5 border border-bronze bg-espresso text-sand">
                    {g.statLabel}
                  </span>
                ) : (
                  <span className="text-sand group-hover:text-cream transition-colors">Play &rarr;</span>
                )}
              </div>
              <div>
                <h3 className="font-display font-semibold text-xl sm:text-2xl text-cream">{g.title}</h3>
                <p className="text-xs text-sand mt-1.5 leading-relaxed">{g.desc}</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
