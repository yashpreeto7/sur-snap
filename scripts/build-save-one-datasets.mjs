import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../src/data/save-one');
const HEADERS = { 'User-Agent': 'MehfilStudio/1.0 (https://github.com/yashpreeto7/sur-snap)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const YEARS = [];
for (let y = 1980; y <= 2025; y += 1) YEARS.push(y);

async function fetchJsonSafe(url, options = {}) {
  for (let i = 0; i < 3; i += 1) {
    try {
      const res = await fetch(url, {
        headers: HEADERS,
        signal: AbortSignal.timeout(9000),
        ...options,
      });
      if (res.status === 429 || res.status >= 500) {
        await sleep(1200 * (i + 1));
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      await sleep(700 * (i + 1));
    }
  }
  return null;
}

async function batchWikiThumbnailsAndDescriptions(wikiPages) {
  const unique = [...new Set(wikiPages.filter(Boolean))];
  const map = new Map();

  for (let i = 0; i < unique.length; i += 40) {
    const chunk = unique.slice(i, i + 40);
    const url =
      'https://en.wikipedia.org/w/api.php?action=query&prop=pageimages|description&pilicense=any&piprop=thumbnail&pithumbsize=400&redirects=1&format=json&titles=' +
      chunk.map((p) => encodeURIComponent(p.replace(/_/g, ' '))).join('|');
    const data = await fetchJsonSafe(url);
    const normalized = new Map();
    for (const n of data?.query?.normalized || []) normalized.set(n.to, n.from);
    const redirects = new Map();
    for (const rd of data?.query?.redirects || []) redirects.set(rd.to, rd.from);

    const pages = Object.values(data?.query?.pages || {});
    for (const p of pages) {
      if (!p?.title) continue;
      const info = {
        title: p.title,
        imageUrl: p.thumbnail?.source || '',
        description: p.description || '',
      };
      map.set(p.title.replace(/ /g, '_'), info);
      map.set(p.title.toLowerCase(), info);
      const fromRd = redirects.get(p.title);
      if (fromRd) {
        map.set(fromRd.replace(/ /g, '_'), info);
        map.set(fromRd.toLowerCase(), info);
      }
      const fromNorm = normalized.get(p.title);
      if (fromNorm) {
        map.set(fromNorm.replace(/ /g, '_'), info);
        map.set(fromNorm.toLowerCase(), info);
      }
    }
    await sleep(120);
  }
  return map;
}

function extractItalicLinksFromTables(html, maxItems = 14) {
  if (!html) return [];
  const tables = [...html.matchAll(/<table[^>]*class="[^"]*wikitable[^"]*"[^>]*>([\s\S]*?)<\/table>/gi)];
  const items = [];
  const seen = new Set();

  for (const t of tables) {
    // Prioritize highest-grossing / awards / top-selling / notable tables, skip hardware/dates tables if possible
    const italicMatches = [...t[1].matchAll(/<i>\s*<a href="\/wiki\/([^"#:]+)"[^>]*>([^<]{2,90})<\/a>/gi)];
    for (const m of italicMatches) {
      const page = decodeURIComponent(m[1]).trim();
      const title = m[2].replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
      const lower = title.toLowerCase();
      if (
        !page ||
        !title ||
        seen.has(lower) ||
        /^(list of|academy award|golden globe|bafta|filmfare|the game awards|nintendo|playstation|xbox|windows|macos|ios|android|arcade)/i.test(title)
      ) {
        continue;
      }
      seen.add(lower);
      items.push({ page, title });
      if (items.length >= maxItems) return items;
    }
  }
  return items;
}

function cleanMediaTitle(rawTitle) {
  return String(rawTitle || '')
    .replace(/\s*\((?:\d{4}\s+)?(?:video\s*game|film|movie|TV\s*series|anime|miniseries)\)\s*$/i, '')
    .trim();
}

function hasMismatchedYear(text, expectedYear) {
  const m = String(text || '').match(/\b(19\d{2}|20\d{2})\b/);
  return Boolean(m && Number(m[1]) !== expectedYear);
}

async function buildGlobalMoviesDeck() {
  console.log('\n[Movies Global] Fetching Wikipedia YYYY_in_film...');
  const rawByYear = new Map();
  const allPages = [];

  for (const year of YEARS) {
    const data = await fetchJsonSafe(
      `https://en.wikipedia.org/w/api.php?action=parse&page=${year}_in_film&prop=text&format=json`,
    );
    const html = data?.parse?.text?.['*'] || '';
    const extracted = extractItalicLinksFromTables(html, 16);
    rawByYear.set(year, extracted);
    for (const e of extracted) allPages.push(e.page);
    await sleep(80);
  }

  const metaMap = await batchWikiThumbnailsAndDescriptions(allPages);
  const buckets = [];
  const seenTitlesGlobal = new Set();

  for (const year of YEARS) {
    const candidates = rawByYear.get(year) || [];
    const withArt = [];
    const fallback = [];
    for (const c of candidates) {
      const info = metaMap.get(c.page) || metaMap.get(c.title.toLowerCase());
      const desc = info?.description || '';
      if (hasMismatchedYear(desc, year)) continue;
      const cleanTitle = cleanMediaTitle(c.title);
      const dedupeKey = cleanTitle.toLowerCase();
      if (seenTitlesGlobal.has(dedupeKey)) continue;

      const item = {
        id: `mg-${year}-${c.page.slice(0, 48)}`,
        title: cleanTitle,
        subtitle: desc ? desc.slice(0, 48) : `${year} Film`,
        year,
        imageUrl: info?.imageUrl || '',
      };
      if (item.imageUrl) {
        withArt.push(item);
        seenTitlesGlobal.add(dedupeKey);
      } else {
        fallback.push(item);
      }
    }
    for (const f of fallback) {
      if (withArt.length >= 8) break;
      if (!seenTitlesGlobal.has(f.title.toLowerCase())) {
        withArt.push(f);
        seenTitlesGlobal.add(f.title.toLowerCase());
      }
    }
    const items = withArt.slice(0, 8);
    if (items.length >= 4) buckets.push({ year, items });
  }
  console.log(`[Movies Global] Built ${buckets.length} years`);
  return buckets;
}

async function buildBollywoodMoviesDeck() {
  console.log('\n[Movies Bollywood] Fetching Wikipedia Hindi films by year...');
  const rawByYear = new Map();
  const allPages = [];

  for (const year of YEARS) {
    const candidatesPages = [
      `List_of_Hindi_films_of_${year}`,
      `${year}_in_Indian_cinema`,
    ];
    let extracted = [];
    for (const p of candidatesPages) {
      const data = await fetchJsonSafe(
        `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(p)}&prop=text&format=json`,
      );
      const html = data?.parse?.text?.['*'] || '';
      extracted = extractItalicLinksFromTables(html, 14);
      if (extracted.length >= 6) break;
    }
    rawByYear.set(year, extracted);
    for (const e of extracted) allPages.push(e.page);
    await sleep(80);
  }

  const metaMap = await batchWikiThumbnailsAndDescriptions(allPages);
  const buckets = [];
  for (const year of YEARS) {
    const candidates = rawByYear.get(year) || [];
    const withArt = [];
    const fallback = [];
    for (const c of candidates) {
      const info = metaMap.get(c.page) || metaMap.get(c.title.toLowerCase());
      const item = {
        id: `mb-${year}-${c.page.slice(0, 48)}`,
        title: c.title,
        subtitle: info?.description ? info.description.slice(0, 48) : `${year} Bollywood`,
        year,
        imageUrl: info?.imageUrl || '',
      };
      if (item.imageUrl) withArt.push(item);
      else fallback.push(item);
    }
    const items = [...withArt, ...fallback].slice(0, 8);
    if (items.length >= 4) buckets.push({ year, items });
  }
  console.log(`[Movies Bollywood] Built ${buckets.length} years`);
  return buckets;
}

async function buildGamesDeck() {
  console.log('\n[Video Games] Fetching exact Category:YYYY video games via CirrusSearch...');
  const buckets = [];
  const seenTitlesGlobal = new Set();

  for (const year of YEARS) {
    const q = `incategory:"${year} video games"`;
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}` +
      '&gsrnamespace=0&gsrlimit=20&prop=pageimages|description&pilicense=any&piprop=thumbnail&pithumbsize=400&format=json';
    const data = await fetchJsonSafe(url);
    const pages = Object.values(data?.query?.pages || {}).sort(
      (a, b) => (a.index ?? 999) - (b.index ?? 999),
    );

    const withArt = [];
    const fallback = [];
    for (const p of pages) {
      const rawTitle = String(p?.title || '').trim();
      if (!rawTitle || /^(List of|Category:)/i.test(rawTitle)) continue;
      const desc = String(p?.description || '');
      if (hasMismatchedYear(desc, year)) continue;
      if (desc && /film|album|magazine|person|company|console|arcade system/i.test(desc) && !/game/i.test(desc)) {
        continue;
      }

      const title = cleanMediaTitle(rawTitle);
      const dedupeKey = title.toLowerCase();
      if (!title || seenTitlesGlobal.has(dedupeKey)) continue;

      const item = {
        id: `vg-${year}-${rawTitle.replace(/\s+/g, '_').slice(0, 48)}`,
        title,
        subtitle: '',
        year,
        imageUrl: p?.thumbnail?.source || '',
      };
      if (item.imageUrl) {
        withArt.push(item);
        seenTitlesGlobal.add(dedupeKey);
      } else {
        fallback.push(item);
      }
      if (withArt.length >= 8) break;
    }

    for (const f of fallback) {
      if (withArt.length >= 8) break;
      const dk = f.title.toLowerCase();
      if (!seenTitlesGlobal.has(dk)) {
        withArt.push(f);
        seenTitlesGlobal.add(dk);
      }
    }

    if (withArt.length >= 4) {
      buckets.push({ year, items: withArt.slice(0, 8) });
    }
    await sleep(100);
  }
  console.log(`[Video Games] Built ${buckets.length} exact-year years`);
  return buckets;
}

async function buildTvShowsDeck() {
  console.log('\n[TV Shows] Fetching TVMaze shows index...');
  const showsByYear = new Map();
  for (let page = 0; page < 26; page += 1) {
    const list = await fetchJsonSafe(`https://api.tvmaze.com/shows?page=${page}`);
    if (!Array.isArray(list) || list.length === 0) break;
    for (const show of list) {
      if (!show?.name || !show?.premiered || !show?.image?.medium) continue;
      const year = Number(String(show.premiered).slice(0, 4));
      if (!year || year < 1980 || year > 2025) continue;
      if (Array.isArray(show.genres) && show.genres.includes('Anime')) continue;
      const score = (show.weight || 0) * ((show.rating?.average || 6.5) / 10);
      const arr = showsByYear.get(year) || [];
      arr.push({ show, score });
      showsByYear.set(year, arr);
    }
    await sleep(60);
  }

  const buckets = [];
  for (const year of YEARS) {
    const candidates = (showsByYear.get(year) || [])
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(({ show }) => ({
        id: `tv-${year}-${show.id}`,
        title: show.name,
        subtitle: show.genres?.slice(0, 2).join(' · ') || show.type || `${year} Series`,
        year,
        imageUrl: show.image.medium,
      }));
    if (candidates.length >= 4) buckets.push({ year, items: candidates });
  }
  console.log(`[TV Shows] Built ${buckets.length} years`);
  return buckets;
}

async function buildAnimeDeck() {
  console.log('\n[Anime] Fetching AniList top popular anime by year...');
  const buckets = [];
  for (const year of YEARS) {
    const query = `{
      Page(perPage: 10) {
        media(type: ANIME, seasonYear: ${year}, sort: POPULARITY_DESC, isAdult: false) {
          id
          title { english romaji }
          coverImage { large }
          studios(isMain: true) { nodes { name } }
          averageScore
        }
      }
    }`;
    const res = await fetchJsonSafe('https://graphql.anilist.co', {
      method: 'POST',
      headers: { ...HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    const list = res?.data?.Page?.media || [];
    const items = [];
    const seen = new Set();
    for (const m of list) {
      const title = (m.title?.english || m.title?.romaji || '').trim();
      const img = m.coverImage?.large || '';
      if (!title || !img) continue;
      const key = title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: `an-${year}-${m.id}`,
        title,
        subtitle: m.studios?.nodes?.[0]?.name || `${year} Anime`,
        year,
        imageUrl: img,
      });
      if (items.length >= 8) break;
    }
    if (items.length >= 4) buckets.push({ year, items });
    await sleep(720); // Respect AniList 90 req/min rate limit safely
  }
  console.log(`[Anime] Built ${buckets.length} years`);
  return buckets;
}

async function runOrLoadDeck(fileName, builderFn) {
  const outPath = path.join(OUT_DIR, fileName);
  if (existsSync(outPath)) {
    try {
      const existing = JSON.parse(await readFile(outPath, 'utf8'));
      if (Array.isArray(existing) && existing.length >= 25) {
        console.log(`[Cache] Reusing ${fileName} (${existing.length} years)`);
        return existing;
      }
    } catch {
      // Rebuild invalid cache
    }
  }
  const data = await builderFn();
  await writeFile(outPath, JSON.stringify(data));
  return data;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const games = await runOrLoadDeck('games.json', buildGamesDeck);
  const moviesGlobal = await runOrLoadDeck('movies-global.json', buildGlobalMoviesDeck);
  const moviesBollywood = await runOrLoadDeck('movies-bollywood.json', buildBollywoodMoviesDeck);
  const tvShows = await runOrLoadDeck('tv-shows.json', buildTvShowsDeck);
  const anime = await runOrLoadDeck('anime.json', buildAnimeDeck);

  console.log('\n=== SAVE ONE DATASETS COMPLETE ===');
  console.log({
    gamesYears: games.length,
    moviesGlobalYears: moviesGlobal.length,
    moviesBollywoodYears: moviesBollywood.length,
    tvShowsYears: tvShows.length,
    animeYears: anime.length,
  });
}

await main();

