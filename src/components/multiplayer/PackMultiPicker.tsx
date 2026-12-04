import { Plus, Settings2 } from 'lucide-react';
import { useId } from 'react';
import type { CategoryId, CategoryMeta, CustomPlaylist } from '../../types/game.ts';
import {
  formatPackSelectionName,
  normalizePackIds,
  togglePackInSelection,
} from '../../utils/packSelection.ts';

interface PackMultiPickerProps {
  categories: readonly CategoryMeta[];
  packCounts: Record<CategoryId, number>;
  customPlaylists: readonly CustomPlaylist[];
  selectedPackIds: string[];
  disabled?: boolean;
  onChange: (nextPackIds: string[], nextPackName: string) => void;
  onOpenImport?: () => void;
  onManagePlaylist?: (playlistId: string) => void;
}

function getActiveCustomTrackCount(pl: CustomPlaylist): number {
  const disabledIds = new Set(pl.disabledIds ?? []);
  const activeCount = pl.tracks.filter((t) => !disabledIds.has(t.id)).length;
  return activeCount > 0 ? activeCount : pl.tracks.length;
}

export function PackMultiPicker({
  categories,
  packCounts,
  customPlaylists,
  selectedPackIds,
  disabled = false,
  onChange,
  onOpenImport,
  onManagePlaylist,
}: PackMultiPickerProps) {
  const fieldId = useId();
  const hintId = useId();
  const normalized = normalizePackIds(selectedPackIds);
  const selectedSet = new Set(normalized);
  const summaryName = formatPackSelectionName(normalized, categories, customPlaylists);

  const estimatedTrackCount = normalized.includes('all-india')
    ? packCounts['all-india']
    : normalized.reduce((sum, id) => {
        if (id.startsWith('custom:')) {
          const match = customPlaylists.find(
            (pl) => `custom:${pl.id}` === id || pl.id === id,
          );
          return sum + (match ? getActiveCustomTrackCount(match) : 0);
        }
        return sum + (packCounts[id as CategoryId] ?? 0);
      }, 0);

  const handleToggle = (toggledId: string) => {
    const nextIds = togglePackInSelection(normalized, toggledId);
    const nextName = formatPackSelectionName(nextIds, categories, customPlaylists);
    onChange(nextIds, nextName);
  };

  return (
    <fieldset
      className="bg-espresso border border-brass-taupe p-3 min-w-0"
      aria-describedby={hintId}
      disabled={disabled}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <legend className="text-[10px] font-mono uppercase tracking-[0.12em] text-clay">
          Music Pack(s) &amp; Custom Playlists
        </legend>
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-[11px] font-semibold text-ochre truncate max-w-[180px]">
            {summaryName}
          </span>
          <span className="px-2 py-0.5 bg-mahogany border border-bronze font-mono text-[10px] text-ochre shrink-0 tabular-nums">
            {estimatedTrackCount.toLocaleString()} songs
          </span>
          {onOpenImport && !disabled && (
            <button
              type="button"
              onClick={onOpenImport}
              className="px-2.5 py-1 rounded-sm bg-terracotta/15 hover:bg-terracotta border border-terracotta/65 text-terracotta-warm hover:text-espresso text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer"
            >
              <Plus size={12} aria-hidden="true" />
              <span>Import Playlist</span>
            </button>
          )}
        </div>
      </div>

      <p id={hintId} className="text-[11px] text-clay mb-2">
        Pick any built-in pack, check 2+ to mix, or import a Spotify / YouTube Music playlist.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {categories.map((cat) => {
          const isChecked = selectedSet.has(cat.id);
          const inputId = `${fieldId}-${cat.id}`;
          return (
            <label
              key={cat.id}
              htmlFor={inputId}
              className={`pack-pill-label px-2.5 py-1.5 border text-xs transition ${
                isChecked
                  ? 'bg-umber border-terracotta text-cream'
                  : 'bg-mahogany border-brass-taupe text-sand hover:border-bronze hover:text-cream'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              <input
                id={inputId}
                type="checkbox"
                name={`${fieldId}-packs`}
                value={cat.id}
                checked={isChecked}
                disabled={disabled}
                onChange={() => handleToggle(cat.id)}
                className="sursnap-checkbox"
              />
              <span className="flex-1 min-w-0 flex items-center justify-between gap-2">
                <span className="font-medium truncate">{cat.name}</span>
                <span className="font-mono text-[10px] text-clay shrink-0 tabular-nums">
                  {packCounts[cat.id]}
                </span>
              </span>
            </label>
          );
        })}

        {customPlaylists.map((pl) => {
          const roomCustomId = pl.id.startsWith('custom:') ? pl.id : `custom:${pl.id}`;
          const isChecked = selectedSet.has(roomCustomId) || selectedSet.has(pl.id);
          const inputId = `${fieldId}-${pl.id}`;
          const count = getActiveCustomTrackCount(pl);
          return (
            <div
              key={pl.id}
              className={`pack-pill-label px-2.5 py-1.5 border text-xs transition flex items-center gap-1.5 ${
                isChecked
                  ? 'bg-umber border-terracotta text-cream'
                  : 'bg-mahogany border-brass-taupe text-sand hover:border-bronze hover:text-cream'
              } ${disabled ? 'opacity-50' : ''}`}
            >
              <label
                htmlFor={inputId}
                className={`flex-1 min-w-0 flex items-center gap-2 ${
                  disabled ? 'cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <input
                  id={inputId}
                  type="checkbox"
                  name={`${fieldId}-packs`}
                  value={roomCustomId}
                  checked={isChecked}
                  disabled={disabled}
                  onChange={() => handleToggle(roomCustomId)}
                  className="sursnap-checkbox"
                />
                <span className="flex-1 min-w-0 flex items-center justify-between gap-2">
                  <span className="font-medium truncate">Custom: {pl.name}</span>
                  <span className="font-mono text-[10px] text-clay shrink-0 tabular-nums">
                    {count}
                  </span>
                </span>
              </label>
              {onManagePlaylist && !disabled && (
                <button
                  type="button"
                  title={`Manage tracks in ${pl.name}`}
                  aria-label={`Manage ${pl.name}`}
                  onClick={() => onManagePlaylist(pl.id)}
                  className="p-1 rounded-sm hover:bg-espresso text-clay hover:text-ochre shrink-0 cursor-pointer transition"
                >
                  <Settings2 size={12} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {customPlaylists.length === 0 && onOpenImport && !disabled && (
        <div className="mt-2.5 rounded-sm bg-mahogany/70 border border-dashed border-brass-taupe px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-sand">
          <span>Want to play your own songs with friends?</span>
          <button
            type="button"
            onClick={onOpenImport}
            className="text-terracotta-warm hover:text-cream font-semibold underline cursor-pointer inline-flex items-center gap-1"
          >
            <Plus size={12} aria-hidden="true" />
            <span>Import Spotify / YouTube playlist</span>
          </button>
        </div>
      )}
    </fieldset>
  );
}

