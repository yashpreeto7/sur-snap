# Mehfil: Save One Suite & 10,000 Song Catalog Expansion Spec

- **Date:** 2026-12-04
- **Status:** Draft for Review
- **Scope:**
  1. **Save One Game Mode (`save-one`):** Faithful recreation of the `saveonegame.com` format (year-by-year elimination, live server vote percentage counters starting from `0%`, Deathmatch knockout bracket, and downloadable summary card) across Video Games, Movies (Global + Bollywood), TV Shows & Anime, and Music (Bollywood/Regional + Global + All Mix).
  2. **Song Catalog Expansion (`~10,000` tracks):** Expand the built-in music catalog from `3,687` verified tracks to `~10,000` verified playable tracks with `releaseYear` and `artworkUrl` via YouTube Music user/top playlists and iTunes lookup/search resolution, adding **Bollywood (60s-present)**, **Desi Pop & Regional**, **Desi Hip Hop**, and a new **Foreign / Global Hits (`foreign-hits`)** pack while leaving **Punjabi (`punjabi`)** untouched at `845` tracks.

---

## 1. Objectives & Constraints

1. **Exact Save One Format:** Do not alter the core `saveonegame.com` rules. Each run walks chronologically year by year across a selected span (e.g., `1980` to `2025` or a chosen decade/era), shows standout cards for the active year (title, artwork/poster, subtitle/developer/director/artist), lets the player **save just one**, reveals real community vote percentages on selection, advances sequentially, and concludes with a grid summary card plus optional **Deathmatch** knockout mode.
2. **Organic 0%-Seeded Community Vote Counter:** Every option begins with `0` votes (`0%`). Votes accumulate strictly from real user plays via server endpoints (`GET /api/save-one/votes` and `POST /api/save-one/vote`).
3. **Ephemeral vs. Persistent Storage on Render:** Votes persist locally on disk (`server/data/save-one-votes.json`) and in RAM for zero-config operation. If an optional persistence environment variable is configured later, the store module can swap cleanly; without one, container restarts/redeploys on Render Free reset ephemeral disk as expected.
4. **Zero-Key Data Pipelines (No Manual Small Lists):**
   - **Music Save One:** Uses Mehfil's expanded `~10,000`-track catalog (with `releaseYear` and `artworkUrl`), allowing optional 30s audio preview playback right on the Save One Music cards.
   - **Video Games, Movies (Global + Bollywood), TV Shows & Anime:** Built into lazy-loaded structured JSON datasets (`src/data/save-one/*.json`) generated via build-time open API scripts (Wikidata SPARQL / Wikipedia REST + Jikan `api.jikan.moe/v4` + TVMaze `api.tvmaze.com` + iTunes APIs) with valid artwork URLs and release years so runtime play never stalls or fails on upstream rate limits.
5. **Catalog Policy for 10,000 Songs:** Add Bollywood (`old-is-gold`, `bollywood-classics`, `modern-bollywood`), Desi Pop & Regional (`desi-pop`), Desi Hip Hop (`dhh-indie`), and Foreign / Global (`foreign-hits`). **Do not add any new Punjabi songs** (`punjabi` remains `845`).
6. **Teakwood Studio UI & Zero Em-Dashes:** All new screens match Mehfil's Acoustic Analog Teakwood palette (`Espresso`, `Mahogany`, `Umber`, `Cream`, `Sand`, `Terracotta`, `Ochre`, `Sage`) and contain zero em-dash characters.

---

## 2. Save One Architecture (`save-one`)

### 2.1 App Integration & Types
- **`src/types/game.ts`:**
  - Extend `AppMode` with `'save-one'`.
  - Add category id `'foreign-hits'` to `CategoryId`.
- **Navigation & Home Hub:**
  - Add `'Save One'` tab to `StudioHeaderNav.tsx` and `StudioFooter.tsx`.
  - Add card `07` (`Save One`, tag `1980-2025`, stats badge `7 Decks`) to `HomeHubView.tsx` (making a balanced directory alongside existing games).
  - Add `'foreign-hits'` card in Quick Mixes (`Global + Desi Mix`) and category lists (`CATEGORIES`, `PackMultiPicker.tsx`, solo category pills, multiplayer host selectors).

### 2.2 Save One Categories & Editions
Defined in `src/types/saveOne.ts` and `src/data/saveOneCatalog.ts`:
1. `games`: **Video Games** (`1980-2025`, Global classics & modern milestones)
2. `movies-global`: **Movies (Global)** (`1980-2025`, Hollywood & world cinema hits)
3. `movies-bollywood`: **Movies (Bollywood)** (`1980-2025`, iconic Hindi cinema by year)
4. `tv-anime`: **TV Shows & Anime** (sub-filter: `All`, `Live-Action & Cartoons`, `Anime`; `1990-2025` or `1980-2025`)
5. `music-india`: **Music (Bollywood & Regional)** (sourced dynamically from Mehfil's Indian song packs grouped by `releaseYear`)
6. `music-foreign`: **Music (Foreign / Global)** (sourced dynamically from `foreign-hits` grouped by `releaseYear`)
7. `music-all`: **Music (Global + Desi Mix)** (merged year slices across all Indian & Foreign music packs)

### 2.3 Exact Save One Gameplay Mechanics (`src/utils/saveOneEngine.ts` + `src/components/arcade/SaveOneView.tsx`)
- **Setup Bar / Deck Switcher:**
  - Pick category/edition card.
  - Pick span (`Full Timeline`, `1980s`, `1990s`, `2000s`, `2010s`, `2020s`) and cards-per-year (`4`, `6`, `8` when available, defaulting to `6` matching saveonegame behavior).
- **Year-by-Year Elimination Screen:**
  - Top horizontal progress strip showing current year index (`Year 12 / 46`), clickable/scroll-synced year pills for already-decided years, and keyboard shortcut hints (`1-8` keys pick card, `Space`/`Enter` advances if auto-advance disabled).
  - Prominent serif **Active Year** header (`1998`, `2007`, etc.).
  - Responsive 3-to-4 column desktop grid of poster/cover cards:
    - Poster/album art (`object-cover`, clean Teakwood fallback badge if an image fails to load)
    - Title + creator/subtitle
    - Optional `Play 15s` audio preview button on Music decks (reusing `audioEngine` + `resolveTrackPreview` so friends can audition a track before saving it)
  - On pick:
    - Locks selection for that year, optimistically submits `POST /api/save-one/vote`, updates/displays **live vote percentage bars** across all options in that year (`0%` before any votes exist -> exact share `(itemVotes / totalYearVotes) * 100`), highlights the winner, and briefly transitions or advances on Spacebar/Next.
- **Summary & Share Card:**
  - Responsive grid displaying every year (`Year` pill + saved title + thumbnail + vote share %).
  - **"Start Deathmatch"** CTA button + **"Download Summary PNG"** (HTML5 Canvas exporter rendering a crisp Teakwood Studio poster grid of all saved picks for sharing in Discord/WhatsApp).
- **Deathmatch Mode (`playDeathmatch`):**
  - Takes the player's saved yearly picks, seeds them into paired `1v1` matchups (power-of-two bracket rounds: Quarterfinals/Round of 16 -> Semis -> Final, advancing automatic byes when odd).
  - Displays side-by-side head-to-head showdown cards until 1 ultimate champion survives.

### 2.4 Save One Vote Counter Server (`server/arcade/saveOneVotesHandler.ts`)
- Wired in both `vite.config.ts` and `server/prodServer.ts`:
  - `GET /api/save-one/votes?deck=<deckId>` -> returns `{ deckId, countsByYear: Record<string, Record<string, number>>, totalVotes }`.
  - `POST /api/save-one/vote` (`{ deckId, year, optionId }`) -> increments vote count (`+1`) with strict bounds validation (`MAX_BODY_BYTES = 16KB`, validated deck/year/option strings, in-memory map flushed debounced to `server/data/save-one-votes.json`).
  - Zero initial bias: every count begins at `0`, so percentages render `0%` on a fresh item and reflect authentic cumulative player votes from there.

---

## 3. ~10,000 Song Catalog Expansion

### 3.1 Target Pack Distribution (~10,000 Playable Tracks)
All tracks MUST have verified Apple iTunes `trackId`, normalized `title`, `trackName`, `artistName`, `albumName`, valid `artworkUrl`, and extracted 4-digit `releaseYear`:
- `old-is-gold` (60s-80s Hindi / Evergreen Classics): `434` -> **~1,100** tracks
- `bollywood-classics` (90s-2000s Bollywood Hits): `490` -> **~1,600** tracks
- `modern-bollywood` (2010s-2026 Bollywood): `956` -> **~2,400** tracks
- `desi-pop` (Coke Studio, Desi Pop, Tamil/Telugu/Marathi/Bangla mainstream & Indie hits): `444` -> **~1,400** tracks
- `dhh-indie` (Desi Hip-Hop & Indie): `518` -> **~900** tracks
- `punjabi` (Punjabi Bangers): **845 (UNCHANGED: zero Punjabi songs added)**
- `foreign-hits` (**NEW Pack: Foreign / Global Hits**): **~1,800** tracks (classic 80s/90s pop/rock/R&B + 2000s-2026 global chart-toppers)
- **Total Built-In Catalog:** **~10,045 tracks** (`> 10,000` verified tracks, with `all-india` covering Indian packs or toggleable alongside `foreign-hits`).

### 3.2 Ingestion & Build Pipeline (`scripts/expand-catalog.mjs`)
- Fetches public top YouTube Music & YouTube playlists (user-curated and top editorial playlists for Bollywood 60s-2020s, Desi Indie/Pop, Regional Indian, DHH, and Global Top Hits) reusing the YouTube playlist extraction logic in `server/playlistImporter.ts`.
- Queries Apple iTunes Search (`country=in` across both Indian and Foreign playlists so every stored `trackId` is 100% playable through `resolveTrackPreview` in `src/services/itunes.ts`) with polite concurrency and backoff, deduplicating by normalized `title + artistName` and verifying playable `previewUrl` presence.
- Keeps existing tracks intact (never deletes working IDs or Punjabi songs) and merges newly verified tracks + `releaseYear` cleanly into `src/data/packs/*.json`.
- Updates `BUILTIN_PACK_COUNTS` (`src/data/categories.ts`), `CatalogClient` (`src/data/catalogClient.ts`), `packSelection.ts` (`BUILTIN_PACK_IDS` includes `'foreign-hits'`), and tests (`batch3.test.ts` / `batch4.test.ts`).

### 3.3 Bundle Performance Guardrails
- Keep every pack split as its own Vite dynamic import chunk (loaded on demand when selected, never bundled into initial JS).
- Strip redundant long album descriptions cleanly if needed, keeping JSON gzip sizes fast (`< 180 KB` per chunk).
- Note on `all-india`: `'all-india'` remains the All-India mix (`old-is-gold` + `bollywood-classics` + `modern-bollywood` + `desi-pop` + `punjabi` + `dhh-indie` = ~8,245 Indian songs), while `'foreign-hits'` (~1,800 songs) appears right alongside it so players can pick Foreign Hits alone, pick any Indian packs, or multi-select both together!

---

## 4. Testing & Verification Plan
- Unit tests (`src/utils/saveOneEngine.test.ts` + updated catalog/pack tests):
  - Save One percentage math (`0%` empty state -> accurate share rounding -> multi-vote aggregation).
  - Year progression, decade filtering, and Deathmatch bracket pairing (power-of-two, odd counts with bye handling, champion determination).
  - Vote API handler unit tests (`GET`/`POST` validation, non-negative bounds, debounced persistence).
  - Expanded catalog integrity test: total `>= 9,800` / `~10,000` tracks, `punjabi` strictly unchanged at `845`, `foreign-hits` populated, zero duplicate IDs, high `releaseYear` coverage for Timeline & Save One Music.
- Final verification gate before push:
  - Zero `—` em-dashes in UI/server copy
  - `npm run lint` (`oxlint` 0 errors, 0 warnings)
  - `npm run build` (`tsc -b && vite build`)
  - Full `node --test` suite passing.
