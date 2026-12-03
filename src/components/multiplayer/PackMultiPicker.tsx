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
      className="rounded-xl bg-[#090B11] border border-white/10 p-3 min-w-0"
      aria-describedby={hintId}
      disabled={disabled}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <legend className="text-[11px] font-mono uppercase tracking-[0.12em] text-slate-400">
          Music Pack(s)
        </legend>
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-semibold text-cyanNeon-300 truncate max-w-[200px]">
            {summaryName}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-cyanNeon-500/10 border border-cyanNeon-400/25 font-mono text-[10px] text-cyanNeon-300 shrink-0">
            {estimatedTrackCount.toLocaleString()} songs
          </span>
        </div>
      </div>

      <p id={hintId} className="text-[11px] text-slate-500 mb-2">
        Pick one category or check 2+ packs to mix playlists together.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {categories.map((cat) => {
          const isChecked = selectedSet.has(cat.id);
          const inputId = `${fieldId}-${cat.id}`;
          return (
            <label
              key={cat.id}
              htmlFor={inputId}
              className={`pack-pill-label px-2.5 py-1.5 rounded-xl border text-xs transition ${
                isChecked
                  ? 'bg-cyanNeon-500/15 border-cyanNeon-400/50 text-white'
                  : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25 hover:bg-white/[0.05]'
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
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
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
            <label
              key={pl.id}
              htmlFor={inputId}
              className={`pack-pill-label px-2.5 py-1.5 rounded-xl border text-xs transition ${
                isChecked
                  ? 'bg-cyanNeon-500/15 border-cyanNeon-400/50 text-white'
                  : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25 hover:bg-white/[0.05]'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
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
                <span className="font-medium truncate">Imported: {pl.name}</span>
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                  {count}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

