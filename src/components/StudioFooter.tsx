import type { AppMode } from '../types/game';

interface StudioFooterProps {
  onSwitchMode: (mode: AppMode) => void;
  onOpenHelp: () => void;
  onOpenBackup?: () => void;
}

const FOOTER_GAMES: Array<{ id: AppMode; label: string }> = [
  { id: 'solo', label: '0.1s Snap' },
  { id: 'multiplayer', label: 'Live Rooms' },
  { id: 'timeline', label: 'Song Timeline' },
  { id: 'artist-snap', label: 'Artist Blitz' },
  { id: 'scale-duel', label: 'Scale Duel' },
  { id: 'emoji-movies', label: 'Cinema Emoji' },
  { id: 'save-one', label: 'Save One' },
];

export function StudioFooter({
  onSwitchMode,
  onOpenHelp,
  onOpenBackup,
}: StudioFooterProps) {
  return (
    <footer className="w-full border-t border-brass-taupe bg-mahogany mt-auto shrink-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-clay">
          <span className="text-cream font-semibold">Mehfil Studio</span>
          <span className="text-bronze">/</span>
          <span>Indian Music &amp; Arcade</span>
        </div>

        <nav aria-label="Footer Games Directory" className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {FOOTER_GAMES.map((game) => (
            <button
              key={game.id}
              type="button"
              onClick={() => onSwitchMode(game.id)}
              className="font-mono text-[11px] uppercase tracking-[0.06em] text-sand hover:text-terracotta-warm transition-colors cursor-pointer"
            >
              {game.label}
            </button>
          ))}
          <span className="text-bronze hidden sm:inline">|</span>
          <button
            type="button"
            onClick={onOpenHelp}
            className="font-mono text-[11px] uppercase tracking-[0.06em] text-ochre hover:text-cream transition-colors cursor-pointer"
          >
            How to Play
          </button>
          {onOpenBackup && (
            <button
              type="button"
              onClick={onOpenBackup}
              className="font-mono text-[11px] uppercase tracking-[0.06em] text-ochre hover:text-cream transition-colors cursor-pointer"
            >
              Custom Packs
            </button>
          )}
        </nav>
      </div>
    </footer>
  );
}

