import { useEffect, useRef, useState } from 'react';
import { HelpCircle, Menu } from 'lucide-react';
import type { AppMode } from '../types/game';
import { VolumeControl } from './VolumeControl';

interface StudioHeaderNavProps {
  appMode: AppMode;
  streak: number;
  points: number;
  activePackName?: string;
  volumePercent: number;
  muted: boolean;
  onChangeVolume: (pct: number) => void;
  onToggleMute: () => void;
  onSwitchMode: (mode: AppMode) => void;
  onOpenHelp: () => void;
  onOpenMobileRail?: () => void;
}

const NAV_ITEMS: Array<{ id: AppMode; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'solo', label: '0.1s Snap' },
  { id: 'multiplayer', label: 'Live Rooms' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'artist-snap', label: 'Artist Blitz' },
  { id: 'scale-duel', label: 'Scale Duel' },
  { id: 'emoji-movies', label: 'Emoji Quiz' },
  { id: 'save-one', label: 'Save One' },
];

export function StudioHeaderNav({
  appMode,
  streak,
  points,
  activePackName,
  volumePercent,
  muted,
  onChangeVolume,
  onToggleMute,
  onSwitchMode,
  onOpenHelp,
  onOpenMobileRail,
}: StudioHeaderNavProps) {
  const headerRef = useRef<HTMLElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);

  const [isWide, setIsWide] = useState(true);

  useEffect(() => {
    const headerEl = headerRef.current;
    const innerEl = innerRef.current;
    const menuEl = menuRef.current;
    if (!headerEl || !innerEl || !menuEl) return;

    const supportsPopover = Object.hasOwn(HTMLElement.prototype, 'popover');
    let lastNarrowWidth = 0;

    const measure = () => {
      const containerWidth = innerEl.clientWidth;
      if (!headerEl.classList.contains('is-wide') && containerWidth <= lastNarrowWidth + 4 && lastNarrowWidth > 0) {
        return;
      }

      headerEl.classList.add('is-measuring');
      const prevPopover = menuEl.getAttribute('popover');

      menuEl.removeAttribute('popover');
      headerEl.classList.add('is-wide');
      const fits = innerEl.scrollWidth <= innerEl.clientWidth + 2;

      if (!fits) {
        lastNarrowWidth = containerWidth;
        headerEl.classList.remove('is-wide');
        if (supportsPopover) {
          menuEl.setAttribute('popover', 'auto');
        }
      } else {
        lastNarrowWidth = 0;
        if (supportsPopover && menuEl.hasAttribute('popover')) {
          try {
            if (menuEl.matches(':popover-open')) menuEl.hidePopover();
          } catch {
            // Ignore
          }
          menuEl.removeAttribute('popover');
        }
      }

      if (prevPopover && !fits && supportsPopover) {
        menuEl.setAttribute('popover', prevPopover);
      }

      setIsWide(fits);
      window.requestAnimationFrame(() => {
        headerEl.classList.remove('is-measuring');
      });
    };

    const observer = new ResizeObserver(measure);
    observer.observe(innerEl);
    observer.observe(menuEl);
    const rafId = window.requestAnimationFrame(measure);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const handleNavClick = (mode: AppMode) => {
    const menuEl = menuRef.current;
    if (menuEl && menuEl.hasAttribute('popover')) {
      try {
        menuEl.hidePopover();
      } catch {
        // Ignore if already hidden
      }
    }
    onSwitchMode(mode);
  };

  return (
    <header
      ref={headerRef}
      className={`site-header w-full border-b border-brass-taupe bg-mahogany sticky top-0 z-30 shrink-0 ${
        isWide ? 'is-wide' : ''
      }`}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6">
        <div
          ref={innerRef}
          className="header-inner min-h-[64px] py-2 flex items-center justify-between gap-3 sm:gap-5"
        >
          {/* Left: Mobile Solo Rail Trigger + MEHFIL Wordmark */}
          <div className="flex items-center gap-2.5">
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
              onClick={() => handleNavClick('home')}
              className="flex items-center gap-2.5 text-left group cursor-pointer"
            >
              <span className="w-2.5 h-6 bg-terracotta inline-block shrink-0" />
              <div className="flex items-baseline gap-2">
                <span className="font-display font-bold text-xl sm:text-2xl tracking-[0.02em] text-cream group-hover:text-terracotta-warm transition-colors">
                  Mehfil
                </span>
                <span className="hidden sm:inline-block font-mono text-[10px] tracking-[0.14em] uppercase text-ochre border border-bronze bg-espresso px-2 py-0.5">
                  STUDIO
                </span>
              </div>
            </button>
          </div>

          {/* Center: Single Semantic Primary Navigation */}
          <nav aria-label="Primary" className="site-nav flex items-center">
            <button
              className="menu-button analog-btn px-3 py-1.5 border border-bronze hover:border-terracotta bg-espresso font-mono text-xs uppercase tracking-[0.08em] text-cream inline-flex items-center gap-1.5 cursor-pointer"
              type="button"
              popoverTarget="mehfil-site-menu"
              popoverTargetAction="toggle"
              aria-controls="mehfil-site-menu"
            >
              <Menu size={14} aria-hidden="true" />
              <span>Games</span>
            </button>

            <ul id="mehfil-site-menu" ref={menuRef} className="site-menu">
              {NAV_ITEMS.map((item) => {
                const isActive = appMode === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => handleNavClick(item.id)}
                      className={`analog-btn w-full text-left px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.07em] border transition cursor-pointer ${
                        isActive
                          ? 'border-terracotta bg-umber text-cream font-semibold'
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
          <div className="flex items-center gap-2 shrink-0">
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
