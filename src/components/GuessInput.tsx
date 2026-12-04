import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Music, Search, X } from 'lucide-react';
import { searchIndianTracks } from '../services/itunes';
import type { CatalogTrack, SearchSuggestion } from '../types/game';
import { normalizeText } from '../utils/matching';

interface GuessInputProps {
  catalog: CatalogTrack[];
  extras?: SearchSuggestion[];
  activeCategory: string;
  activeCategories?: string[];
  roomCode?: string;
  placeholder?: string;
  disabled: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onSelectGuess: (suggestion: SearchSuggestion) => void;
}

const MAX_SUGGESTIONS = 8;

export function GuessInput({
  catalog,
  extras = [],
  activeCategory,
  activeCategories,
  roomCode,
  placeholder = 'Search song title or artist...',
  disabled,
  inputRef: externalRef,
  onSelectGuess,
}: GuessInputProps) {
  const inputId = useId();
  const listboxId = useId();
  const [query, setQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState<SearchSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const internalRef = useRef<HTMLInputElement>(null);
  const inputRef = externalRef ?? internalRef;

  const { localMatches, totalLocalCount } = useMemo(() => {
    const q = normalizeText(query);
    if (q.length === 0) {
      return { localMatches: [] as SearchSuggestion[], totalLocalCount: 0 };
    }

    const activeSet = new Set(
      (activeCategories && activeCategories.length > 0 ? activeCategories : [activeCategory]).filter(Boolean),
    );
    const orderedCatalog =
      activeSet.has('all-india') || activeSet.size === 0
        ? catalog
        : [
            ...catalog.filter((t) => activeSet.has(t.category)),
            ...catalog.filter((t) => !activeSet.has(t.category)),
          ];

    const allLocal: SearchSuggestion[] = [
      ...orderedCatalog.map((t) => ({
        id: t.id,
        title: t.title,
        trackName: t.trackName,
        artistName: t.artistName,
        albumName: t.albumName,
        artworkUrl: t.artworkUrl,
      })),
      ...extras,
    ];

    const filtered = allLocal.filter((t) => {
      const hay = normalizeText(`${t.title} ${t.trackName} ${t.artistName} ${t.albumName}`);
      return hay.includes(q);
    });

    return {
      localMatches: filtered.slice(0, MAX_SUGGESTIONS),
      totalLocalCount: filtered.length,
    };
  }, [activeCategories, activeCategory, catalog, extras, query]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const roomPromise: Promise<SearchSuggestion[]> = roomCode
          ? fetch(
              `/api/rooms/${encodeURIComponent(roomCode)}/suggest?q=${encodeURIComponent(trimmed)}`,
              { signal: controller.signal },
            )
              .then((r) => (r.ok ? (r.json() as Promise<{ suggestions?: SearchSuggestion[] }>) : null))
              .then((payload) => payload?.suggestions ?? [])
              .catch(() => [])
          : Promise.resolve([]);

        const [roomResults, itunesResults] = await Promise.all([
          roomPromise,
          searchIndianTracks(trimmed, controller.signal).catch(() => [] as SearchSuggestion[]),
        ]);
        setRemoteResults([...roomResults, ...itunesResults]);
      } catch {
        // Ignore aborted or rate-limited remote search errors; local matches stay instant
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, roomCode]);

  const combinedSuggestions = useMemo<SearchSuggestion[]>(() => {
    const seen = new Set<string>();
    const merged: SearchSuggestion[] = [];

    for (const item of [...localMatches, ...remoteResults]) {
      const key = `${normalizeText(item.title)}::${normalizeText(item.artistName)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
      if (merged.length >= MAX_SUGGESTIONS) break;
    }

    return merged;
  }, [localMatches, remoteResults]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const choose = (item: SearchSuggestion) => {
    onSelectGuess(item);
    setQuery('');
    setRemoteResults([]);
    setIsSearching(false);
    setHighlightedIndex(0);
    setIsOpen(false);
  };

  const activeIndex =
    combinedSuggestions.length > 0
      ? Math.min(highlightedIndex, combinedSuggestions.length - 1)
      : 0;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen && query.trim().length >= 1 && combinedSuggestions.length > 0) {
        setIsOpen(true);
      } else if (combinedSuggestions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % combinedSuggestions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (combinedSuggestions.length > 0) {
        setHighlightedIndex((prev) =>
          prev === 0 ? combinedSuggestions.length - 1 : prev - 1,
        );
      }
    } else if (e.key === 'Enter') {
      if (isOpen && combinedSuggestions[activeIndex]) {
        e.preventDefault();
        choose(combinedSuggestions[activeIndex]);
      }
    } else if (e.key === 'Escape') {
      if (isOpen) {
        e.stopPropagation();
        setIsOpen(false);
      }
    }
  };

  const showDropdown = isOpen && query.trim().length >= 1 && !disabled;
  const totalCount = Math.max(totalLocalCount, combinedSuggestions.length);
  const remaining = Math.max(0, totalCount - combinedSuggestions.length);

  return (
    <div className="w-full max-w-[580px] mx-auto relative" ref={containerRef}>
      <label htmlFor={inputId} className="visually-hidden">
        Search song title or artist
      </label>

      <div className="relative group">
        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
          <Search
            size={15}
            className="text-clay group-focus-within:text-terracotta transition-colors"
            aria-hidden="true"
          />
        </div>

        <input
          ref={inputRef}
          id={inputId}
          type="text"
          value={query}
          disabled={disabled}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            showDropdown && combinedSuggestions[activeIndex]
              ? `${listboxId}-opt-${activeIndex}`
              : undefined
          }
          onChange={(e) => {
            const nextValue = e.target.value;
            setQuery(nextValue);
            setHighlightedIndex(0);
            if (nextValue.trim().length < 2) {
              setRemoteResults([]);
              setIsSearching(false);
            }
            setIsOpen(nextValue.trim().length >= 1);
          }}
          onFocus={() => {
            if (query.trim().length >= 1) {
              setIsOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          className="w-full h-12 pl-10 pr-18 bg-espresso border border-brass-taupe focus:border-terracotta text-sm text-cream placeholder:text-clay outline-none transition-colors disabled:opacity-50"
        />

        <div className="absolute inset-y-0 right-0 pr-3 flex items-center gap-1.5">
          {isSearching && (
            <span
              className="w-3.5 h-3.5 rounded-full border-2 border-brass-taupe border-t-terracotta animate-spin"
              aria-hidden="true"
            />
          )}
          {query.length > 0 && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                setRemoteResults([]);
                setIsSearching(false);
                setHighlightedIndex(0);
                setIsOpen(false);
                inputRef.current?.focus();
              }}
              className="text-sand hover:text-cream p-1 cursor-pointer"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center justify-center w-5 h-5 text-[10px] font-mono text-sand bg-mahogany border border-brass-taupe">
            /
          </kbd>
        </div>
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] bg-espresso border border-bronze shadow-2xl z-40 p-1.5">
          {combinedSuggestions.length === 0 ? (
            <div className="px-4 py-3 text-xs text-sand text-center">
              {isSearching ? (
                <span>Searching catalog...</span>
              ) : (
                <span>
                  No matching tracks found for &ldquo;
                  <span className="text-cream">{query}</span>&rdquo;
                </span>
              )}
            </div>
          ) : (
            <>
              <ul
                id={listboxId}
                role="listbox"
                aria-label="Matching songs"
                className="flex flex-col gap-0.5 max-h-[272px] overflow-y-auto custom-scroll divide-y divide-brass-taupe/40"
              >
                {combinedSuggestions.map((song, idx) => {
                  const isHighlighted = idx === activeIndex;
                  return (
                    <li
                      key={`${song.id}-${idx}`}
                      id={`${listboxId}-opt-${idx}`}
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        choose(song);
                      }}
                      className={`w-full px-2.5 py-2 text-left flex items-center justify-between gap-2.5 transition cursor-pointer ${
                        isHighlighted
                          ? 'bg-umber border-l-2 border-l-terracotta'
                          : 'hover:bg-mahogany'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {song.artworkUrl ? (
                          <img
                            src={song.artworkUrl}
                            alt=""
                            loading="lazy"
                            className="w-8 h-8 object-cover shrink-0 bg-mahogany border border-brass-taupe"
                          />
                        ) : (
                          <span
                            className="w-8 h-8 shrink-0 bg-mahogany border border-brass-taupe flex items-center justify-center text-clay"
                            aria-hidden="true"
                          >
                            <Music size={14} />
                          </span>
                        )}

                        <div className="flex flex-col min-w-0">
                          <span
                            className={`text-xs font-semibold truncate ${
                              isHighlighted ? 'text-ochre' : 'text-cream'
                            }`}
                          >
                            {song.title}
                          </span>
                          <span className="text-[11px] text-sand truncate">
                            {song.artistName}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 border shrink-0 ${
                          isHighlighted
                            ? 'text-cream bg-terracotta border-terracotta font-semibold'
                            : 'text-clay bg-mahogany border-brass-taupe'
                        }`}
                      >
                        ↵
                      </span>
                    </li>
                  );
                })}
              </ul>

              {remaining > 0 && (
                <div className="mt-1 pt-1.5 border-t border-brass-taupe px-2 flex items-center justify-between text-[10px] font-mono text-clay">
                  <span>
                    Showing {combinedSuggestions.length} of {totalCount} matches
                  </span>
                  <span>Keep typing to narrow {remaining} more</span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
