import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPlaylistFromUrl } from '../server/playlistImporter.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKS_DIR = path.resolve(__dirname, '../src/data/packs');

const PACK_TARGETS = {
  'old-is-gold': 1050,
  'bollywood-classics': 1550,
  'modern-bollywood': 2500,
  'desi-pop': 1400,
  'dhh-indie': 850,
  'foreign-hits': 1900,
  // punjabi stays untouched at 845 -> Total target ~10,095
};

const YTM_SEARCH_QUERIES = {
  'old-is-gold': [
    'evergreen hindi songs 70s 80s playlist',
    'kishore kumar lata mangeshkar rafı top hits playlist',
    'rd burman evergreen hits playlist',
    '60s 70s 80s bollywood classics playlist',
    'asha bhosle mukesh jagjit singh classics',
  ],
  'bollywood-classics': [
    '90s bollywood superhit songs playlist',
    '2000s bollywood romantic hits playlist',
    'udit narayan alka yagnik kumar sanu hits playlist',
    'emraan hashmi kk shreya ghoshal hit songs',
    'sonu nigam atif aslam 2000s bollywood playlist',
    'ar rahman 90s 2000s hindi classics',
  ],
  'modern-bollywood': [
    'top bollywood songs 2010 to 2025 playlist',
    'best of arijit singh bollywood hits playlist',
    'bollywood party dance hits 2015 2025 playlist',
    'hindi blockbuster movie songs 2012 2024 playlist',
    'pritam amit trivedi sachin jigar vishal shekhar hits',
    'latest bollywood trending songs 2024 2025',
    'bollywood romantic hits 2010 2025 playlist',
  ],
  'desi-pop': [
    'indian indie pop coke studio hits playlist',
    'tamil top hit songs anirudh ar rahman playlist',
    'telugu blockbuster songs playlist',
    'hindi indie prateek kuhad anuv jain ritviz playlist',
    'indian viral pop hits 2020 2025 playlist',
    'malayalam marathi bengali superhit songs',
  ],
  'dhh-indie': [
    'desi hip hop top songs playlist',
    'krsna seedhe maut divine raftaar top hits',
    'indian hip hop rap bangers playlist',
    'mc stan king hanumankind badshah rap hits',
  ],
  'foreign-hits': [
    'top global pop hits playlist',
    'best english songs 2010 to 2025 playlist',
    'classic english hits 80s 90s 2000s playlist',
    'the weeknd taylor swift bruno mars ed sheeran hits',
    'top english hip hop rnb hits playlist',
    'billboard hot 100 biggest hits of all time playlist',
    'global viral english songs 2020 2025 playlist',
    'billie eilish dua lipa drake kendrick lamar hits',
  ],
};

const SEED_ARTISTS_BY_PACK = {
  'old-is-gold': [
    'Kishore Kumar', 'Lata Mangeshkar', 'Mohammed Rafi', 'Asha Bhosle',
    'R.D. Burman', 'Mukesh', 'Manna Dey', 'Hemant Kumar', 'Mahendra Kapoor',
    'Geeta Dutt', 'Jagjit Singh', 'S.P. Balasubrahmanyam', 'Bappi Lahiri',
    'Talat Mahmood', 'Yesudas', 'Shailendra Singh', 'Chitra',
  ],
  'bollywood-classics': [
    'Udit Narayan', 'Alka Yagnik', 'Kumar Sanu', 'Sonu Nigam', 'A.R. Rahman',
    'KK', 'Shaan', 'Sunidhi Chauhan', 'Shreya Ghoshal', 'Atif Aslam',
    'Sukhwinder Singh', 'Hariharan', 'Abhijeet', 'Kavita Krishnamurthy',
    'Sadhana Sargam', 'Himesh Reshammiya', 'Kailash Kher', 'Rahat Fateh Ali Khan',
    'Jatin-Lalit', 'Shankar-Ehsaan-Loy', 'Nadeem-Shravan', 'Roop Kumar Rathod',
  ],
  'modern-bollywood': [
    'Arijit Singh', 'Pritam', 'Vishal-Shekhar', 'Sachin-Jigar', 'Amit Trivedi',
    'Jubin Nautiyal', 'Darshan Raval', 'Neha Kakkar', 'Asees Kaur', 'Armaan Malik',
    'Vishal Mishra', 'B Praak', 'Tanishk Bagchi', 'Sachet Tandon', 'Mithoon',
    'Ankit Tiwari', 'Mohit Chauhan', 'Shilpa Rao', 'Jonita Gandhi', 'Badshah',
    'A.R. Rahman', 'Ajay-Atul', 'Salim-Sulaiman', 'Anirudh Ravichander',
  ],
  'desi-pop': [
    'Coke Studio', 'Prateek Kuhad', 'Anuv Jain', 'Ritviz', 'Lucky Ali',
    'A.R. Rahman', 'Anirudh Ravichander', 'Ilaiyaraaja', 'Sid Sriram',
    'Devi Sri Prasad', 'Thaman S', 'Harris Jayaraj', 'G.V. Prakash Kumar',
    'Sanam', 'The Local Train', 'When Chai Met Toast', 'Osho Jain',
    'Zaeden', 'King', 'Jasleen Royal', 'Papon', 'Arijit Singh', 'Amit Trivedi',
  ],
  'dhh-indie': [
    'DIVINE', 'KR$NA', 'Raftaar', 'Seedhe Maut', 'EMIWAY BANTAI', 'MC STAN',
    'King', 'Karma', 'Hanumankind', 'Ikka', 'Nucleya', 'Broda V', 'Raga',
    'Prabh Deep', 'Yashraj', 'Naezy', 'Panther', 'Paradox', 'Bella',
  ],
  'foreign-hits': [
    'The Weeknd', 'Taylor Swift', 'Bruno Mars', 'Ed Sheeran', 'Dua Lipa',
    'Coldplay', 'Imagine Dragons', 'Billie Eilish', 'Ariana Grande', 'Justin Bieber',
    'Drake', 'Kendrick Lamar', 'Eminem', 'Rihanna', 'Lady Gaga', 'Maroon 5',
    'Post Malone', 'SZA', 'Sabrina Carpenter', 'Olivia Rodrigo', 'Harry Styles',
    'Charlie Puth', 'Shawn Mendes', 'Linkin Park', 'Queen', 'Michael Jackson',
    'Adele', 'Beyonce', 'Katy Perry', 'Calvin Harris', 'David Guetta', 'Avicii',
    'Daft Punk', 'Arctic Monkeys', 'OneRepublic', 'Sam Smith', 'Sia',
    'The Chainsmokers', 'Twenty One Pilots', 'Backstreet Boys', 'Whitney Houston',
    'Shakira', 'Bad Bunny', 'Travis Scott', 'Metro Boomin', 'Kanye West',
    'John Legend', 'Elton John', 'ABBA', 'Nirvana', 'Metallica',
  ],
};

const PUNJABI_EXCLUDE_RE = /\b(punjabi|bhangra|sidhu moose|diljit dosanjh|karan aujla|ap dhillon|gurdas maan|babbu maan|ammy virk|gippy grewal|sherry mann|mankirt aulakh|parmesh verma|satinder sartaaj)\b/i;
const NOISE_TRACK_RE = /\b(lofi|lo-fi|slowed|reverb|karaoke|instrumental|ringtone|8d audio|mashup|unplugged cover|tribute|cover band|dialogue|jukebox|medley|remix|dj mix|nightcore|sped up|acoustic version)\b/i;

function normalizeText(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDisplayTitle(raw) {
  return String(raw || '')
    .replace(/\s*\((?:From|Original Motion Picture Soundtrack|Feat\.?|feat\.?|with)[^)]*\)/gi, '')
    .replace(/\s*\[(?:From|Original)[^\]]*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function primaryArtistOf(raw) {
  return normalizeText(
    String(raw || '').split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b/i)[0] || raw,
  );
}

function dedupeKey(title, artist) {
  return `${normalizeText(title)}::${primaryArtistOf(artist)}`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function searchYtMusicPlaylists(query) {
  try {
    const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20250101.01.00', hl: 'en', gl: 'IN' } },
        query,
      }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const out = [];
    const seen = new Set();
    function walk(n) {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) {
        for (const item of n) walk(item);
        return;
      }
      const plId = typeof n.playlistId === 'string' ? n.playlistId : null;
      const brId = typeof n.browseId === 'string' && /^(VLPL|RDCLAK5uy_)/.test(n.browseId)
        ? n.browseId.replace(/^VL/, '')
        : null;
      const candidate = plId || brId;
      if (candidate && /^(PL|RDCLAK5uy_)/.test(candidate) && !candidate.startsWith('RDAM') && !seen.has(candidate)) {
        seen.add(candidate);
        out.push(candidate);
      }
      for (const v of Object.values(n)) walk(v);
    }
    walk(data);
    return out.slice(0, 6);
  } catch {
    return [];
  }
}

const ARTIST_CACHE_FILE = path.resolve(__dirname, '../.tmp-itunes-artist-cache.json');
let artistFetchCache = {};

async function loadArtistCache() {
  if (!existsSync(ARTIST_CACHE_FILE)) return;
  try {
    artistFetchCache = JSON.parse(await readFile(ARTIST_CACHE_FILE, 'utf8')) || {};
  } catch {
    artistFetchCache = {};
  }
}

async function saveArtistCache() {
  try {
    await writeFile(ARTIST_CACHE_FILE, JSON.stringify(artistFetchCache));
  } catch {
    // Ignore cache write errors
  }
}

async function fetchItunesSearch(term, limit = 50, country = 'in') {
  const cacheKey = `${term.toLowerCase()}::${limit}::${country}`;
  if (Array.isArray(artistFetchCache[cacheKey])) {
    return artistFetchCache[cacheKey];
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=musicTrack&country=${country}&media=music&limit=${limit}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (res.status === 403 || res.status === 429) {
        console.log(`  [Rate limit ${res.status}] cooling 8s...`);
        await sleep(8000);
        continue;
      }
      if (!res.ok) return [];
      const data = await res.json();
      const results = Array.isArray(data.results) ? data.results : [];
      artistFetchCache[cacheKey] = results.map((h) => ({
        trackId: h.trackId,
        previewUrl: h.previewUrl,
        trackName: h.trackName,
        artistName: h.artistName,
        collectionName: h.collectionName,
        artworkUrl100: h.artworkUrl100,
        releaseDate: h.releaseDate,
      }));
      return artistFetchCache[cacheKey];
    } catch {
      await sleep(800);
    }
  }
  return [];
}

function yearMatchesPack(packId, releaseYear, isExplicitYtmMatch = false) {
  if (!releaseYear || isExplicitYtmMatch) return true;
  if (packId === 'old-is-gold') return releaseYear >= 1945 && releaseYear <= 1991;
  if (packId === 'bollywood-classics') return releaseYear >= 1988 && releaseYear <= 2011;
  if (packId === 'modern-bollywood') return releaseYear >= 2008 && releaseYear <= 2027;
  return releaseYear >= 1950 && releaseYear <= 2027;
}

function toCatalogTrack(hit, packId, isExplicitYtmMatch = false) {
  if (!hit?.trackId || !hit?.previewUrl || !hit?.trackName || !hit?.artistName) return null;
  if (NOISE_TRACK_RE.test(hit.trackName) || NOISE_TRACK_RE.test(hit.collectionName || '')) return null;
  if (packId !== 'foreign-hits' && PUNJABI_EXCLUDE_RE.test(`${hit.trackName} ${hit.artistName} ${hit.collectionName || ''}`)) {
    return null;
  }
  const yearNum = hit.releaseDate ? Number(String(hit.releaseDate).slice(0, 4)) : undefined;
  const releaseYear = yearNum && Number.isFinite(yearNum) && yearNum >= 1940 && yearNum <= 2027 ? yearNum : undefined;
  if (!yearMatchesPack(packId, releaseYear, isExplicitYtmMatch)) return null;

  const title = cleanDisplayTitle(hit.trackName);
  if (!title || title.length < 2) return null;
  const artworkUrl = String(hit.artworkUrl100 || '').replace('100x100bb', '300x300bb');
  if (!artworkUrl) return null;

  return {
    id: hit.trackId,
    title,
    trackName: hit.trackName,
    artistName: hit.artistName,
    albumName: hit.collectionName || title,
    artworkUrl,
    category: packId,
    ...(releaseYear ? { releaseYear } : {}),
  };
}

async function readJsonSafe(filePath, fallback = []) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

async function main() {
  await loadArtistCache();
  const existingPacks = {
    'old-is-gold': await readJsonSafe(path.join(PACKS_DIR, 'old-is-gold.json')),
    'bollywood-classics': await readJsonSafe(path.join(PACKS_DIR, 'bollywood-classics.json')),
    'modern-bollywood': await readJsonSafe(path.join(PACKS_DIR, 'modern-bollywood.json')),
    'desi-pop': await readJsonSafe(path.join(PACKS_DIR, 'desi-pop.json')),
    punjabi: await readJsonSafe(path.join(PACKS_DIR, 'punjabi.json')),
    'dhh-indie': await readJsonSafe(path.join(PACKS_DIR, 'dhh-indie.json')),
    'foreign-hits': await readJsonSafe(path.join(PACKS_DIR, 'foreign-hits.json')),
  };

  const globalSeenIds = new Set();
  const globalSeenKeys = new Set();
  for (const tracks of Object.values(existingPacks)) {
    for (const t of tracks) {
      globalSeenIds.add(t.id);
      globalSeenKeys.add(dedupeKey(t.title, t.artistName));
    }
  }

  console.log('Initial total:', Object.values(existingPacks).reduce((s, a) => s + a.length, 0));

  for (const [packId, targetCount] of Object.entries(PACK_TARGETS)) {
    const packTracks = existingPacks[packId];
    console.log(`\n=== Expanding ${packId}: current ${packTracks.length} -> target ${targetCount} ===`);
    if (packTracks.length >= targetCount) continue;

    // 1) Pull real YT Music community/top playlists
    const queries = YTM_SEARCH_QUERIES[packId] || [];
    const playlistIds = new Set();
    for (const q of queries) {
      const found = await searchYtMusicPlaylists(q);
      for (const pid of found) playlistIds.add(pid);
      await sleep(150);
    }
    console.log(`Discovered ${playlistIds.size} YT Music playlists for ${packId}`);

    const rawYtmTracks = [];
    const rawSeen = new Set();
    for (const pid of [...playlistIds].slice(0, 14)) {
      try {
        const pl = await importPlaylistFromUrl(`https://music.youtube.com/playlist?list=${pid}`);
        if (packId !== 'foreign-hits' && PUNJABI_EXCLUDE_RE.test(pl.name)) continue;
        for (const rt of pl.tracks) {
          if (NOISE_TRACK_RE.test(rt.title)) continue;
          if (packId !== 'foreign-hits' && PUNJABI_EXCLUDE_RE.test(`${rt.title} ${rt.artist}`)) continue;
          const k = dedupeKey(rt.title, rt.artist);
          if (globalSeenKeys.has(k) || rawSeen.has(k)) continue;
          rawSeen.add(k);
          rawYtmTracks.push(rt);
        }
      } catch {
        // Skip private or unfetchable playlist
      }
      await sleep(100);
    }
    console.log(`Extracted ${rawYtmTracks.length} net-new raw YT Music candidate tracks for ${packId}`);

    // 2) Pre-load artist catalog cache from iTunes (200 tracks per artist in bulk)
    const artistCounts = new Map();
    for (const seedArtist of SEED_ARTISTS_BY_PACK[packId] || []) {
      artistCounts.set(seedArtist, 50);
    }
    for (const rt of rawYtmTracks) {
      const a = String(rt.artist || '').split(/,|&|\bfeat\.?\b/i)[0].trim();
      if (a.length >= 2 && a.toLowerCase() !== 'indian music') {
        artistCounts.set(a, (artistCounts.get(a) || 0) + 1);
      }
    }

    const topArtists = [...artistCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, packId === 'foreign-hits' ? 52 : 36)
      .map((e) => e[0]);

    const itunesPoolByTitleArtist = new Map();
    const artistCatalogPool = [];
    for (let idx = 0; idx < topArtists.length; idx += 1) {
      const artistName = topArtists[idx];
      const wasCached = Array.isArray(artistFetchCache[`${artistName.toLowerCase()}::200::in`]);
      const hits = await fetchItunesSearch(artistName, 200, 'in');
      for (const h of hits) {
        const rawTr = toCatalogTrack(h, packId, true);
        if (!rawTr) continue;
        const k = dedupeKey(rawTr.title, rawTr.artistName);
        if (!itunesPoolByTitleArtist.has(k)) {
          itunesPoolByTitleArtist.set(k, rawTr);
        }
        const strictTr = toCatalogTrack(h, packId, false);
        if (strictTr && !artistCatalogPool.some((x) => x.id === strictTr.id)) {
          artistCatalogPool.push(strictTr);
        }
      }
      if ((idx + 1) % 12 === 0) {
        console.log(`  [${packId}] fetched ${idx + 1}/${topArtists.length} artists (${artistCatalogPool.length} era tracks)`);
      }
      if (!wasCached) await sleep(950);
    }
    await saveArtistCache();
    console.log(`Loaded ${itunesPoolByTitleArtist.size} YTM-matchable + ${artistCatalogPool.length} era-matched iTunes tracks across ${topArtists.length} artists for ${packId}`);

    const perArtistAdded = new Map();
    const addTrackIfValid = (tr, maxPerArtist = 38) => {
      if (packTracks.length >= targetCount) return false;
      if (globalSeenIds.has(tr.id)) return false;
      const k = dedupeKey(tr.title, tr.artistName);
      if (globalSeenKeys.has(k)) return false;
      const pa = primaryArtistOf(tr.artistName);
      if ((perArtistAdded.get(pa) || 0) >= maxPerArtist) return false;
      globalSeenIds.add(tr.id);
      globalSeenKeys.add(k);
      perArtistAdded.set(pa, (perArtistAdded.get(pa) || 0) + 1);
      packTracks.push(tr);
      return true;
    };

    // Match extracted YT Music tracks first against bulk artist pool
    for (const rt of rawYtmTracks) {
      if (packTracks.length >= targetCount) break;
      const k = dedupeKey(rt.title, rt.artist);
      const cached = itunesPoolByTitleArtist.get(k);
      if (cached) {
        addTrackIfValid(cached, 45);
      }
    }

    // Top up remaining quota from the verified YT-artist bulk pool
    if (packTracks.length < targetCount) {
      for (const tr of artistCatalogPool) {
        if (packTracks.length >= targetCount) break;
        addTrackIfValid(tr, packId === 'foreign-hits' ? 50 : 32);
      }
    }

    // Second pass with higher per-artist allowance only if still under target
    if (packTracks.length < targetCount) {
      for (const tr of artistCatalogPool) {
        if (packTracks.length >= targetCount) break;
        addTrackIfValid(tr, 95);
      }
    }

    console.log(`Finished ${packId}: ${packTracks.length} tracks saved`);
    await writeFile(path.join(PACKS_DIR, `${packId}.json`), JSON.stringify(packTracks));
  }

  const grandTotal = Object.values(existingPacks).reduce((s, a) => s + a.length, 0);
  console.log('\n=== FINAL PACK COUNTS ===');
  for (const [k, v] of Object.entries(existingPacks)) {
    console.log(`${k}: ${v.length}`);
  }
  console.log('TOTAL TRACKS:', grandTotal);
}

await main();
