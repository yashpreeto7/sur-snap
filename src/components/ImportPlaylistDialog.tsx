import { useEffect, useId, useRef, useState } from 'react';
import { Link2, Loader2, Sparkles, Upload, X } from 'lucide-react';
import {
  importAndResolvePlaylist,
  type ImportProgress,
} from '../services/playlistImportClient';
import type { CustomPlaylist } from '../types/game';
import { parsePackBackupJson } from '../utils/packBackup';

interface ImportPlaylistDialogProps {
  open: boolean;
  existingPlaylists: CustomPlaylist[];
  initialTargetId: string | null;
  onClose: () => void;
  onImported: (playlist: CustomPlaylist, mergeIntoId: string | null) => void;
}

export function ImportPlaylistDialog({
  open,
  existingPlaylists,
  initialTargetId,
  onClose,
  onImported,
}: ImportPlaylistDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const urlInputId = useId();
  const targetSelectId = useId();
  const nameInputId = useId();
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [url, setUrl] = useState('');
  const [customName, setCustomName] = useState('');
  const [selectedTarget, setSelectedTarget] = useState<string>('__new__');
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Sync destination when dialog is opened for a specific pack
  const resolvedTarget =
    selectedTarget !== '__new__' &&
    existingPlaylists.some((p) => p.id === selectedTarget)
      ? selectedTarget
      : initialTargetId &&
          existingPlaylists.some((p) => p.id === initialTargetId)
        ? initialTargetId
        : '__new__';

  // Fallback light-dismiss for browsers without <dialog closedby="any"> support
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
      if (pressedOutside && isOutside(e) && !isImporting) {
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
  }, [isImporting]);

  const handleCancelImport = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsImporting(false);
    setProgress(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || isImporting) return;

    setError(null);
    setIsImporting(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const mergeIntoId = resolvedTarget === '__new__' ? null : resolvedTarget;

    try {
      const playlist = await importAndResolvePlaylist(
        url.trim(),
        mergeIntoId ? '' : customName,
        (prog) => setProgress(prog),
        controller.signal,
      );
      setUrl('');
      setCustomName('');
      setSelectedTarget('__new__');
      setProgress(null);
      setIsImporting(false);
      onImported(playlist, mergeIntoId);
      dialogRef.current?.close();
    } catch (err) {
      if (controller.signal.aborted) return;
      setIsImporting(false);
      setProgress(null);
      setError(
        err instanceof Error ? err.message : 'Unable to import playlist.',
      );
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isImporting) return;

    setError(null);
    const mergeIntoId = resolvedTarget === '__new__' ? null : resolvedTarget;
    try {
      const text = await file.text();
      const restored = parsePackBackupJson(text, mergeIntoId ? undefined : customName);
      setUrl('');
      setCustomName('');
      setSelectedTarget('__new__');
      onImported(restored, mergeIntoId);
      dialogRef.current?.close();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not read pack backup file.',
      );
    }
  };

  const targetPack = existingPlaylists.find((p) => p.id === resolvedTarget);

  return (
    <dialog
      ref={dialogRef}
      className="sursnap-dialog"
      aria-labelledby="import-dialog-title"
      {...({ closedby: isImporting ? 'none' : 'any' } as Record<string, string>)}
      onClose={() => {
        handleCancelImport();
        setSelectedTarget('__new__');
        setError(null);
        if (dialogRef.current) {
          dialogRef.current.returnValue = '';
        }
        onClose();
      }}
    >
      <div className="w-full bg-mahogany p-6 border border-bronze shadow-2xl text-cream">
        <div className="flex items-center justify-between mb-3 pb-3 border-b border-brass-taupe">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 bg-espresso border border-ochre flex items-center justify-center text-ochre">
              <Link2 size={15} aria-hidden="true" />
            </span>
            <h1 id="import-dialog-title" className="font-display font-semibold text-lg text-cream">
              {targetPack ? `Add Songs to ${targetPack.name}` : 'Import Playlist Link'}
            </h1>
          </div>

          <form method="dialog">
            <button
              type="submit"
              className="w-8 h-8 bg-espresso border border-brass-taupe hover:border-ochre flex items-center justify-center text-sand hover:text-cream transition cursor-pointer"
              aria-label="Close import modal"
              value="close"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </form>
        </div>

        <p className="text-xs text-sand leading-relaxed mb-4">
          Paste any public <strong className="text-cream">YouTube / YT Music</strong>{' '}
          (500 to 1,000+ songs),{' '}
          <strong className="text-cream">Apple Music</strong>, or{' '}
          <strong className="text-cream">Spotify</strong> playlist link.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor={urlInputId}
              className="block text-[10px] font-mono font-semibold uppercase tracking-[0.12em] text-clay mb-1.5"
            >
              Playlist URL
            </label>
            <input
              id={urlInputId}
              type="url"
              required
              autoFocus
              disabled={isImporting}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://music.youtube.com/playlist?list=... or apple.com/..."
              className="w-full px-3.5 py-2.5 bg-espresso border border-brass-taupe focus:border-terracotta text-xs sm:text-sm text-cream placeholder:text-clay outline-none transition disabled:opacity-60"
            />
          </div>

          {existingPlaylists.length > 0 && (
            <div>
              <label
                htmlFor={targetSelectId}
                className="block text-[10px] font-mono font-semibold uppercase tracking-[0.12em] text-clay mb-1.5"
              >
                Destination
              </label>
              <select
                id={targetSelectId}
                disabled={isImporting}
                value={resolvedTarget}
                onChange={(e) => setSelectedTarget(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-espresso border border-brass-taupe focus:border-terracotta text-xs sm:text-sm text-cream outline-none transition disabled:opacity-60"
              >
                <option value="__new__">Create a new pack</option>
                {existingPlaylists.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    Add to: {pl.name} ({pl.tracks.length} tracks)
                  </option>
                ))}
              </select>
            </div>
          )}

          {targetPack ? (
            <p className="text-[11px] text-sand bg-espresso border border-brass-taupe px-3 py-2">
              New tracks from this link will merge into{' '}
              <strong className="text-cream">{targetPack.name}</strong> with duplicates skipped automatically.
            </p>
          ) : (
            <div>
              <label
                htmlFor={nameInputId}
                className="block text-[10px] font-mono font-semibold uppercase tracking-[0.12em] text-clay mb-1.5"
              >
                Pack Name <span className="text-sand">(Optional)</span>
              </label>
              <input
                id={nameInputId}
                type="text"
                disabled={isImporting}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Leave blank to use playlist title"
                className="w-full px-3.5 py-2.5 bg-espresso border border-brass-taupe focus:border-terracotta text-xs sm:text-sm text-cream placeholder:text-clay outline-none transition disabled:opacity-60"
              />
            </div>
          )}

          {progress && (
            <div className="bg-espresso border border-ochre/60 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-ochre font-medium flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  {progress.stage === 'extracting'
                    ? 'Reading playlist pages...'
                    : `Preparing tracks (${progress.matched} ready)...`}
                </span>
                {progress.total > 0 && (
                  <span className="font-mono text-[11px] text-sand tabular-nums">
                    {progress.processed}/{progress.total}
                  </span>
                )}
              </div>
              {progress.total > 0 && (
                <div className="h-1.5 w-full bg-umber overflow-hidden">
                  <div
                    className="h-full bg-terracotta transition-all duration-200"
                    style={{
                      width: `${Math.min(100, (progress.processed / progress.total) * 100)}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="bg-rust/15 border border-rust px-3 py-2.5 text-xs text-cream"
            >
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2.5 pt-1">
            {isImporting ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleCancelImport}
                  className="analog-btn px-4 py-2.5 bg-espresso border border-bronze text-cream text-xs font-mono uppercase tracking-wider cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <button
                  type="submit"
                  className="analog-btn w-full py-2.5 bg-terracotta hover:bg-terracotta-warm text-cream border border-terracotta font-mono text-xs font-bold uppercase tracking-[0.09em] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <span>{targetPack ? 'Merge & Play' : 'Import & Play'}</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleBackupFileSelected(e)}
                  className="visually-hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="analog-btn w-full py-2 bg-espresso hover:bg-umber border border-brass-taupe hover:border-ochre text-sand hover:text-cream font-mono text-[11px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Upload size={13} aria-hidden="true" />
                  <span>
                    {targetPack
                      ? 'Or Merge From Backup (.json)'
                      : 'Or Restore From Backup (.json)'}
                  </span>
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </dialog>
  );
}
