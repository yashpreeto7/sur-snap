import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isVerifiedMediaThemeMatch, normalizeThemeMatchText } from '../src/utils/saveOneThemeMatcher.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKS_DIR = path.resolve(__dirname, '../src/data/packs');
const SAVE_ONE_DIR = path.resolve(__dirname, '../src/data/save-one');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const US_GAME_OST_QUERIES = [
  'The Greatest Video Game Music London Philharmonic Orchestra',
  'Super Guitar Bros video game',
  'Bandai Namco Game Music',
  'Pac-Man Official Soundtrack Bandai Namco',
  'Aperture Science Psychoacoustic Laboratories Portal',
  "Martin O'Donnell Halo Original Soundtrack",
  'Gustavo Santaolalla The Last of Us Original Soundtrack',
  'Koji Kondo Mario Zelda',
  'Nobuo Uematsu Final Fantasy Original Soundtrack',
  'Yoko Shimomura Kingdom Hearts',
  'C418 Minecraft Volume',
  'Toby Fox Undertale Soundtrack',
  'Mick Gordon Doom Original Game Soundtrack',
  'Bear McCreary God of War Soundtrack',
  'Darren Korb Hades Original Soundtrack',
  'Akira Yamaoka Silent Hill Original Soundtrack',
  'Harry Gregson-Williams Metal Gear Solid',
  'Jeremy Soule Elder Scrolls Skyrim',
  'Lena Raine Celeste Original Soundtrack',
  'Christopher Larkin Hollow Knight',
  'Donkey Kong Country soundtrack',
  'Tetris Theme video game music',
  'Sonic the Hedgehog Sega Sound Team',
  'Resident Evil Capcom Sound Team',
  'Street Fighter Capcom Sound Team',
  'Grand Theft Auto V Original Score',
  'Red Dead Redemption 2 Original Score',
  'Elden Ring Original Soundtrack',
  'Persona 5 Shoji Meguro',
  'Witcher 3 Wild Hunt Soundtrack',
  'Cyberpunk 2077 Original Score',
  'Legend of Zelda video game theme',
];

const US_FILM_TV_ANIME_QUERIES = [
  'John Williams film soundtrack',
  'Hans Zimmer motion picture soundtrack',
  'Howard Shore Lord of the Rings soundtrack',
  'Danny Elfman soundtrack',
  'Alan Silvestri Avengers soundtrack',
  'Michael Giacchino soundtrack',
  'Ramin Djawadi Game of Thrones television soundtrack',
  'Ludwig Goransson soundtrack',
  'Thomas Newman soundtrack',
  'James Horner Titanic Avatar soundtrack',
  'Studio Ghibli Joe Hisaishi soundtrack',
  'Television Theme Songs original',
  'Stranger Things soundtrack',
  'Breaking Bad original score',
  'Hiroyuki Sawano Attack on Titan',
  'Yuki Hayashi My Hero Academia',
  'Yasuharu Takanashi Naruto',
  'Yoko Kanno Cowboy Bebop',
  'Shiro Sagisu Evangelion',
  'Evan Call Frieren soundtrack',
];

const IN_BOLLYWOOD_OST_QUERIES = [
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
  'Chak De India soundtrack',
  'Rockstar motion picture soundtrack',
  'Aashiqui 2 soundtrack',
  'Kabir Singh soundtrack',
];

async function fetchItunesBatch(term, country) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=musicTrack&country=${country}&media=music&limit=200`;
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

function buildWordIndex(pool) {
  const wordIndex = new Map();
  const dedupedPool = [];
  const seenIds = new Set();

  for (const item of pool) {
    if (!item.trackId || seenIds.has(item.trackId)) continue;
    seenIds.add(item.trackId);
    const idx = dedupedPool.length;
    dedupedPool.push(item);

    const tokens = new Set(
      normalizeThemeMatchText(`${item.collectionName || ''} ${item.trackName}`)
        .split(' ')
        .filter((w) => w.length >= 3),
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

  return { wordIndex, dedupedPool };
}

async function main() {
  const bollywoodPool = [];
  for (const pf of ['old-is-gold.json', 'bollywood-classics.json', 'modern-bollywood.json', 'desi-pop.json']) {
    const p = path.join(PACKS_DIR, pf);
    if (!existsSync(p)) continue;
    for (const r of JSON.parse(await readFile(p, 'utf8'))) {
      bollywoodPool.push({
        trackId: r.id,
        trackName: r.trackName,
        artistName: r.artistName,
        collectionName: r.albumName,
        releaseDate: r.releaseYear ? `${r.releaseYear}-01-01` : undefined,
      });
    }
  }

  for (const q of IN_BOLLYWOOD_OST_QUERIES) {
    const hits = await fetchItunesBatch(q, 'in');
    for (const h of hits) bollywoodPool.push(h);
    await sleep(600);
  }
  console.log(`Bollywood pool ready (${bollywoodPool.length} candidates).`);

  const gamePool = [];
  for (const q of US_GAME_OST_QUERIES) {
    const hits = await fetchItunesBatch(q, 'us');
    for (const h of hits) gamePool.push(h);
    await sleep(600);
  }
  console.log(`US Game OST pool ready (${gamePool.length} candidates).`);

  const filmTvPool = [];
  for (const q of US_FILM_TV_ANIME_QUERIES) {
    const hits = await fetchItunesBatch(q, 'us');
    for (const h of hits) filmTvPool.push(h);
    await sleep(600);
  }
  console.log(`US Film/TV/Anime pool ready (${filmTvPool.length} candidates).`);

  const decks = [
    { file: 'games.json', group: 'games', isBollywood: false, pool: buildWordIndex(gamePool) },
    { file: 'movies-bollywood.json', group: 'movies', isBollywood: true, pool: buildWordIndex(bollywoodPool) },
    { file: 'movies-global.json', group: 'movies', isBollywood: false, pool: buildWordIndex(filmTvPool) },
    { file: 'tv-shows.json', group: 'tv', isBollywood: false, pool: buildWordIndex(filmTvPool) },
    { file: 'anime.json', group: 'tv', isBollywood: false, pool: buildWordIndex(filmTvPool) },
  ];

  for (const deck of decks) {
    const filePath = path.join(SAVE_ONE_DIR, deck.file);
    const buckets = JSON.parse(await readFile(filePath, 'utf8'));
    let matchedCount = 0;
    let totalCount = 0;

    for (const bucket of buckets) {
      for (const item of bucket.items) {
        totalCount += 1;
        // Clear any prior mismatched theme ids cleanly before re-evaluating
        delete item.trackId;
        delete item.fallbackQuery;

        const normTokens = normalizeThemeMatchText(item.title)
          .split(' ')
          .filter((w) => w.length >= 3);
        const anchorToken = normTokens.sort((a, b) => b.length - a.length)[0];
        if (!anchorToken) continue;

        const candidateIndices = deck.pool.wordIndex.get(anchorToken) || [];
        for (const cIdx of candidateIndices) {
          const cand = deck.pool.dedupedPool[cIdx];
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
    console.log(`[Strict Theme Enrich] ${deck.file}: ${matchedCount}/${totalCount} clean matches`);
  }
}

await main();
