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

  const games: Array<{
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
      desc: 'Unveil 6 progressive audio slices from Intro or Hook across curated Desi packs.',
      accent: 'terracotta',
      statLabel: stats.bestStreak > 0 ? `Streak ${stats.bestStreak}` : null,
    },
    {
      num: '02',
      id: 'multiplayer',
      tag: 'Up to 12 Players',
      title: 'Live Party Rooms',
      desc: 'Host private or public listening lounges with Buzz-In, Speed Race, Teams, and Timeline.',
      accent: 'ochre',
      statLabel: '5 Modes',
    },
    {
      num: '03',
      id: 'timeline',
      tag: 'Chronology',
      title: 'Song Timeline',
      desc: 'Hear blind previews and place each track onto your release-year timeline strip.',
      accent: 'terracotta',
      statLabel: timelineBestScore > 0 ? `Best ${timelineBestScore}` : null,
    },
    {
      num: '04',
      id: 'artist-snap',
      tag: 'Rapid 4-Choice',
      title: 'Artist Blitz',
      desc: 'Catch the voice in 3 seconds and pick the matching Indian artist under pressure.',
      accent: 'ochre',
      statLabel: artistBestScore > 0 ? `Best ${artistBestScore}` : null,
    },
    {
      num: '05',
      id: 'scale-duel',
      tag: 'Live Country API',
      title: 'Scale Duel',
      desc: 'Compare population, land area, and land borders across 249 nations in real time.',
      accent: 'terracotta',
      statLabel: scaleBestStreak > 0 ? `Best ${scaleBestStreak}` : '249 Countries',
    },
    {
      num: '06',
      id: 'emoji-movies',
      tag: '136 Films',
      title: 'Cinema Emoji Quiz',
      desc: 'Decode Bollywood, Pan-Indian, and Hollywood titles from visual emoji clues.',
      accent: 'ochre',
      statLabel: emojiBestScore > 0 ? `Best ${emojiBestScore}` : '4 Decks',
    },
    {
      num: '07',
      id: 'save-one',
      tag: '1980-2025 · Live Votes',
      title: 'Save One',
      desc: 'Save 1 game, movie, show, anime, or song per year across decades and settle the Deathmatch bracket.',
      accent: 'terracotta',
      statLabel: '8 Decks',
    },
  ];

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col gap-6">
      {/* Main 12-Col Teakwood Studio Directory */}
      <section className="grid grid-cols-1 lg:grid-cols-12 border border-brass-taupe bg-mahogany">
        {/* Left Editorial Column (5 cols) */}
        <div className="lg:col-span-5 p-6 sm:p-9 border-b lg:border-b-0 lg:border-r border-brass-taupe studio-linen-bg flex flex-col justify-between gap-8">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 border border-bronze bg-espresso font-mono text-[10px] uppercase tracking-[0.14em] text-ochre">
              <span className="w-1.5 h-1.5 bg-ochre" />
              LISTENING ROOM &amp; ARCADE
            </div>

            <h1 className="font-display font-semibold text-3xl sm:text-5xl leading-[1.08] tracking-tight text-cream mt-6">
              Name the raga, film, and voice in seconds.
            </h1>

            <p className="mt-4 text-sm sm:text-base text-sand leading-relaxed">
              An intimate Indian music and party arcade. Jump straight into 0.1s song rounds, live listening rooms, chronology reels, world scale duels, and emoji cinema sprints with zero sign-up.
            </p>
          </div>

          <div className="p-4 border border-brass-taupe bg-espresso grid grid-cols-2 gap-4 font-mono">
            <div>
              <div className="text-[10px] uppercase tracking-[0.12em] text-clay">SONGS CATALOG</div>
              <div className="text-xs sm:text-sm font-semibold text-ochre mt-1 tabular-nums">
                {totalSongs.toLocaleString()} TRACKS / {totalPacks} PACKS
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.12em] text-clay">ARCHIVE &amp; DATA</div>
              <div className="text-xs sm:text-sm font-semibold text-cream mt-1 tabular-nums">
                249 NATIONS / 136 FILMS
              </div>
            </div>
          </div>
        </div>

        {/* Right 6-Game Architectural Directory (7 cols) */}
        <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-5 bg-espresso/35">
          <div className="flex items-center justify-between pb-3 border-b border-brass-taupe font-mono text-[11px] uppercase tracking-[0.12em] text-clay">
            <span>GAME DIRECTORY</span>
            <span className="text-sand">07 MODES OPEN</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 my-auto">
            {games.map((g, idx) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onLaunchMode(g.id)}
                className={`analog-btn group text-left p-4 sm:p-5 border border-brass-taupe bg-mahogany hover:bg-umber flex flex-col justify-between gap-4 cursor-pointer ${
                  g.accent === 'terracotta' ? 'hover:border-terracotta' : 'hover:border-ochre'
                } ${games.length % 2 === 1 && idx === games.length - 1 ? 'md:col-span-2' : ''}`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em]">
                  <span
                    className={`font-semibold ${
                      g.accent === 'terracotta' ? 'text-terracotta' : 'text-ochre'
                    }`}
                  >
                    {g.num} / {g.tag}
                  </span>
                  {g.statLabel ? (
                    <span className="px-1.5 py-0.5 border border-bronze bg-espresso text-sand">
                      {g.statLabel}
                    </span>
                  ) : (
                    <span className="text-sand group-hover:text-cream transition-colors">
                      Play &rarr;
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="font-display font-semibold text-xl sm:text-2xl text-cream">
                    {g.title}
                  </h2>
                  <p className="text-xs text-sand mt-1.5 leading-relaxed">{g.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Instant Mix Shelf (Quick-Launch into Solo Snap) */}
      <section className="border border-brass-taupe bg-mahogany px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-sand">
          QUICK MIX LAUNCHER (SOLO SNAP)
        </div>
        <div className="flex flex-wrap gap-2">
          {QUICK_MIXES.map((mix) => (
            <button
              key={mix.label}
              type="button"
              onClick={() => onLaunchMode('solo', mix.packIds)}
              className="analog-btn px-3 py-1.5 border border-brass-taupe hover:border-terracotta bg-espresso hover:bg-umber text-xs font-medium text-cream inline-flex items-center gap-2 cursor-pointer"
            >
              <span>{mix.label}</span>
              <span className="font-mono text-[10px] uppercase text-ochre">{mix.tag}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
