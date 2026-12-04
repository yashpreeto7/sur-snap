import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface HelpDialogProps {
  open: boolean;
  onClose: () => void;
}

export function HelpDialog({ open, onClose }: HelpDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="sursnap-dialog"
      aria-labelledby="help-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = '';
        }
        onClose();
      }}
    >
      <div className="w-full bg-mahogany p-6 border border-bronze shadow-2xl text-cream">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-brass-taupe">
          <h1 id="help-dialog-title" className="font-display font-semibold text-xl text-cream">
            How to Play Mehfil
          </h1>
          <form method="dialog">
            <button
              type="submit"
              className="w-8 h-8 border border-brass-taupe bg-espresso hover:border-ochre flex items-center justify-center text-sand hover:text-cream transition cursor-pointer"
              aria-label="Close help"
              value="close"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </form>
        </div>

        <div className="space-y-3 text-sm text-sand leading-relaxed">
          <p>Identify each Bollywood, Desi, or Global music track in the shortest audio slice:</p>
          <ul className="space-y-2 text-xs text-sand">
            <li className="flex items-start gap-2.5 bg-espresso p-3 border border-brass-taupe">
              <span className="px-1.5 py-0.5 bg-terracotta text-cream font-mono font-bold shrink-0">
                01
              </span>
              <span>
                Press the <strong className="text-cream">Play</strong> button (or{' '}
                <kbd className="px-1 py-0.5 bg-umber border border-brass-taupe font-mono text-[10px] text-cream">
                  Space
                </kbd>
                ) to audition the first <strong className="text-ochre">0.1s</strong> snippet.
              </span>
            </li>
            <li className="flex items-start gap-2.5 bg-espresso p-3 border border-brass-taupe">
              <span className="px-1.5 py-0.5 bg-ochre text-espresso font-mono font-bold shrink-0">
                02
              </span>
              <span>
                Type in the search field (shortcut{' '}
                <kbd className="px-1 py-0.5 bg-umber border border-brass-taupe font-mono text-[10px] text-cream">
                  /
                </kbd>
                ) to pick your answer. An <strong className="text-ochre">Ochre</strong> artist tile means you matched the artist on another song.
              </span>
            </li>
            <li className="flex items-start gap-2.5 bg-espresso p-3 border border-brass-taupe">
              <span className="px-1.5 py-0.5 bg-umber border border-bronze text-cream font-mono font-bold shrink-0">
                03
              </span>
              <span>
                Use <strong className="text-cream">Skip</strong> (or{' '}
                <kbd className="px-1 py-0.5 bg-umber border border-brass-taupe font-mono text-[10px] text-cream">
                  S
                </kbd>
                ) to unlock longer stems (<span className="font-mono text-cream">1s, 3s, 7s, 15s, 30s</span>), toggle Hook mode (~14s), or click <strong className="text-cream">Give Up</strong>.
              </span>
            </li>
          </ul>
        </div>

        <form method="dialog">
          <button
            type="submit"
            autoFocus
            value="ok"
            className="analog-btn mt-5 w-full py-2.5 bg-terracotta hover:bg-terracotta-warm text-cream border border-terracotta font-mono text-xs font-bold uppercase tracking-[0.1em] cursor-pointer"
          >
            Got It
          </button>
        </form>
      </div>
    </dialog>
  );
}
