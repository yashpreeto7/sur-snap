import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isVerifiedMediaThemeMatch, normalizeThemeMatchText } from '../src/utils/saveOneThemeMatcher.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKS_DIR = path.resolve(__dirname, '../src/data/packs');
const SAVE_ONE_DIR = path.resolve(__dirname, '../src/data/save-one');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const OST_BATCH_QUERIES = [
  // Global films / TV composers
  'John Williams film soundtrack',
  'Hans Zimmer motion picture soundtrack',
  'Howard Shore soundtrack',
  'Danny Elfman soundtrack',
  'Alan Silvestri soundtrack',
  'Michael Giacchino soundtrack',
  'Ramin Djawadi television soundtrack',
  'Ludwig Goransson soundtrack',
  'Alexandre Desplat soundtrack',
  'Trent Reznor soundtrack',
  'Thomas Newman soundtrack',
  'James Horner soundtrack',
  'Ennio Morricone soundtrack',
  'Studio Ghibli Joe Hisaishi soundtrack',
  // Video games OST composers & flagship labels
  'Martin O Donnell Halo soundtrack',
  'Gustavo Santaolalla Last of Us soundtrack',
  'Jeremy Soule Elder Scrolls soundtrack',
  'Koji Kondo Mario Zelda soundtrack',
  'Nobuo Uematsu Final Fantasy soundtrack',
  'Yoko Shimomura Kingdom Hearts soundtrack',
  'C418 Minecraft soundtrack',
  'Toby Fox Undertale soundtrack',
  'Mick Gordon Doom soundtrack',
  'Bear McCreary God of War soundtrack',
  'Darren Korb Hades soundtrack',
  'Akira Yamaoka Silent Hill soundtrack',
  'Harry Gregson-Williams Metal Gear soundtrack',
  'Lena Raine Celeste soundtrack',
  // Anime / TV theme hubs
  'Hiroyuki Sawano Attack on Titan',
  'Yuki Hayashi My Hero Academia',
  'Yasuharu Takanashi Naruto soundtrack',
  'Yoko Kanno Cowboy Bebop',
  'Shiro Sagisu Evangelion',
  'Evan Call Frieren soundtrack',
  'TV Size Anime Opening',
  'Television Theme Songs',
  // Bollywood blockbuster film OST albums
  'Dilwale Dulhania Le Jayenge soundtrack',
  'Kuch Kuch Hota Hai soundtrack',
  'Sholay soundtrack',
  'Lagaan soundtrack',
  '3 Idiots soundtrack',
  'Kabhi Khushi Kabhie Gham soundtrack',
  'Rang De Basanti soundtrack',
  'Zindagi Na Milegi Dobara soundtrack',
  'Yeh Jawaani Hai Deewani soundtrack',
  'Om Shanti Om soundtrack',
  'Bajrangi Bhaijaan soundtrack',
  'Dangal soundtrack',
  'Baahubali soundtrack',
  'RRR soundtrack',
  'Jawan soundtrack',
  'Pathaan soundtrack',
  'Animal motion picture soundtrack',
  'Stree 2 soundtrack',
  'Brahmastra soundtrack',
  'Chak De India soundtrack',
  'Rockstar motion picture soundtrack',
  'Aashiqui 2 soundtrack',
  'Kabir Singh soundtrack',
];

async function fetchItunesBatch(term) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=musicTrack&country=in&media=music&limit=200`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (res.status === 403 || res.status === 429) {
        await sleep(8000);
        continue;
      }
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.results) ? data.results.filter((x) => Boolean(x.previewUrl)) : [];
    } catch {
      await sleep(700);
    }
  }
  return [];
}

async function main() {
  // 1) Index our local 10,095 verified tracks by normalized album name (zero network cost!)
  const packFiles = [
    'old-is-gold.json',
    'bollywood-classics.json',
    'modern-bollywood.json',
    'desi-pop.json',
    'dhh-indie.json',
    'punjabi.json',
    'foreign-hits.json',
  ];

  const pool = [];
  for (const pf of packFiles) {
    const p = path.join(PACKS_DIR, pf);
    if (!existsSync(p)) continue;
    const rows = JSON.parse(await readFile(p, 'utf8'));
    for (const r of rows) {
      pool.push({
        trackId: r.id,
        trackName: r.trackName,
        artistName: r.artistName,
        collectionName: r.albumName,
        previewUrl: 'local',
        releaseDate: r.releaseYear ? `${r.releaseYear}-01-01` : undefined,
      });
    }
  }
  console.log(`Indexed ${pool.length} local tracks.`);

  // 2) Fetch ~55 batch soundtrack / composer catalogs (limit=200)
  for (let i = 0; i < OST_BATCH_QUERIES.length; i += 1) {
    const hits = await fetchItunesBatch(OST_BATCH_QUERIES[i]);
    for (const h of hits) {
      pool.push({
        trackId: h.trackId,
        trackName: h.trackName,
        artistName: h.artistName,
        collectionName: h.collectionName,
        previewUrl: h.previewUrl,
        releaseDate: h.releaseDate,
      });
    }
    if ((i + 1) % 15 === 0) {
      console.log(`Fetched ${i + 1}/${OST_BATCH_QUERIES.length} soundtrack batches (pool: ${pool.length})`);
    }
    await sleep(650);
  }

  // Dedupe pool cleanly & build fast word index by normalized album/track words
  const wordIndex = new Map();
  const dedupedPool = [];
  const seenIds = new Set();
  for (const item of pool) {
    if (!item.trackId || seenIds.has(item.trackId)) continue;
    seenIds.add(item.trackId);
    const idx = dedupedPool.length;
    dedupedPool.push(item);

    const tokens = new Set(
      normalizeThemeMatchText(`${item.collectionName || ''} ${item.trackName}`).split(' ').filter((w) => w.length >= 3),
    );
    for (const tok of tokens) {
      let arr = wordIndex.get(tok);
      if (!arr) {
        arr = [];
        wordIndex.set(tok, arr);
      }
      arr.push(idx);
    }
  }

  const decks = [
    { file: 'movies-bollywood.json', group: 'movies', isBollywood: true },
    { file: 'movies-global.json', group: 'movies', isBollywood: false },
    { file: 'games.json', group: 'games', isBollywood: false },
    { file: 'tv-shows.json', group: 'tv', isBollywood: false },
    { file: 'anime.json', group: 'tv', isBollywood: false },
  ];

  for (const deck of decks) {
    const filePath = path.join(SAVE_ONE_DIR, deck.file);
    const buckets = JSON.parse(await readFile(filePath, 'utf8'));
    let matchedCount = 0;
    let totalCount = 0;

    for (const bucket of buckets) {
      for (const item of bucket.items) {
        totalCount += 1;
        if (item.trackId) {
          matchedCount += 1;
          continue;
        }
        const normTokens = normalizeThemeMatchText(item.title)
          .split(' ')
          .filter((w) => w.length >= 3);
        const anchorToken = normTokens.sort((a, b) => b.length - a.length)[0];
        if (!anchorToken) continue;

        const candidateIndices = wordIndex.get(anchorToken) || [];
        for (const cIdx of candidateIndices) {
          const cand = dedupedPool[cIdx];
          if (
            isVerifiedMediaThemeMatch(item.title, bucket.year, deck.group, cand, {
              isBollywood: deck.isBollywood,
            })
          ) {
            item.trackId = cand.trackId;
            item.fallbackQuery = `${cand.trackName} ${cand.artistName}`.slice(0, 100);
            matchedCount += 1;
            break;
          }
        }
      }
    }

    await writeFile(filePath, JSON.stringify(buckets));
    console.log(`[Theme Enrich] ${deck.file}: ${matchedCount}/${totalCount} items pre-verified with trackId`);
  }
}

await main();

