import { HelpCircle, Menu } from 'lucide-react';
import type { AppMode } from '../types/game';
import { VolumeControl } from './VolumeControl';

export type NavGroupId = 'home' | 'music' | 'live' | 'arcade';

interface StudioHeaderNavProps {
  appMode: AppMode;
  activeHomeGroup?: NavGroupId;
  streak: number;
  points: number;
  activePackName?: string;
  volumePercent: number;
  muted: boolean;
  onChangeVolume: (pct: number) => void;
  onToggleMute: () => void;
  onNavigateGroup: (group: NavGroupId) => void;
  onOpenHelp: () => void;
  onOpenMobileRail?: () => void;
}

const TOP_GROUPS: Array<{ id: NavGroupId; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'music', label: 'Music' },
  { id: 'live', label: 'Live Rooms' },
  { id: 'arcade', label: 'Arcade' },
];

function resolveActiveGroup(appMode: AppMode, activeHomeGroup?: NavGroupId): NavGroupId {
  if (appMode === 'solo' || appMode === 'timeline' || appMode === 'artist-snap') return 'music';
  if (appMode === 'multiplayer') return 'live';
  if (appMode === 'scale-duel' || appMode === 'emoji-movies' || appMode === 'save-one') {
    return 'arcade';
  }
  return activeHomeGroup ?? 'home';
}

export function StudioHeaderNav({
  appMode,
  activeHomeGroup,
  streak,
  points,
  activePackName,
  volumePercent,
  muted,
  onChangeVolume,
  onToggleMute,
  onNavigateGroup,
  onOpenHelp,
  onOpenMobileRail,
}: StudioHeaderNavProps) {
  const currentGroup = resolveActiveGroup(appMode, activeHomeGroup);

  return (
    <header className="w-full border-b border-brass-taupe bg-mahogany sticky top-0 z-30 shrink-0">
      <div className="max-w-7xl mx-auto px-3 sm:px-6">
        <div className="min-h-[62px] py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          {/* Left: Mobile Solo Rail Trigger + MEHFIL Wordmark */}
          <div className="flex items-center gap-2.5 shrink-0">
            {appMode === 'solo' && onOpenMobileRail && (
              <button
                type="button"
                aria-label="Open Music Packs Drawer"
                onClick={onOpenMobileRail}
                className="lg:hidden analog-btn px-2.5 py-1.5 border border-bronze bg-espresso hover:border-ochre text-cream font-mono text-[11px] uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                title={activePackName ? `Pack: ${activePackName}` : 'Choose Pack'}
              >
                <Menu size={14} aria-hidden="true" />
                <span>Packs</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigateGroup('home')}
              className="flex items-center gap-2 text-left group cursor-pointer"
            >
              <span className="w-2.5 h-6 bg-terracotta inline-block shrink-0" />
              <div className="flex items-baseline gap-2">
                <span className="font-display font-bold text-xl sm:text-2xl tracking-[0.02em] text-cream group-hover:text-terracotta-warm transition-colors">
                  Mehfil
                </span>
                <span className="hidden md:inline-block font-mono text-[10px] tracking-[0.14em] uppercase text-ochre border border-bronze bg-espresso px-2 py-0.5">
                  STUDIO
                </span>
              </div>
            </button>
          </div>

          {/* Center: Clean PlayDaily Hub-First Inline Nav (No Hamburger Dropdown) */}
          <nav aria-label="Primary" className="order-3 sm:order-2 w-full sm:w-auto flex items-center justify-center sm:justify-start border-t sm:border-t-0 border-brass-taupe/70 pt-2 sm:pt-0">
            <ul className="flex items-center gap-1.5 sm:gap-2">
              {TOP_GROUPS.map((item) => {
                const isActive = currentGroup === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => onNavigateGroup(item.id)}
                      className={`analog-btn px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] border transition cursor-pointer whitespace-nowrap ${
                        isActive
                          ? item.id === 'live'
                            ? 'border-ochre bg-umber text-ochre font-semibold'
                            : 'border-terracotta bg-umber text-cream font-semibold'
                          : 'border-transparent text-sand hover:text-cream hover:border-brass-taupe'
                      }`}
                    >
                      {item.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Right: Session Streak + Volume + Help */}
          <div className="order-2 sm:order-3 flex items-center gap-2 shrink-0">
            <div
              className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 border border-brass-taupe bg-espresso font-mono text-[11px] uppercase tracking-[0.08em] text-ochre tabular-nums"
              aria-label="Session streak and score"
            >
              <span>
                STREAK <strong className="text-cream font-semibold">{streak}</strong>
              </span>
              {appMode === 'solo' && (
                <>
                  <span className="text-bronze">/</span>
                  <span>
                    <strong className="text-cream font-semibold">{points}</strong> PTS
                  </span>
                </>
              )}
            </div>

            <VolumeControl
              volumePercent={volumePercent}
              muted={muted}
              onChangeVolume={onChangeVolume}
              onToggleMute={onToggleMute}
            />

            <button
              type="button"
              aria-label="How to Play"
              onClick={onOpenHelp}
              className="analog-btn w-9 h-9 border border-brass-taupe hover:border-ochre bg-espresso flex items-center justify-center text-sand hover:text-cream cursor-pointer"
            >
              <HelpCircle size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
