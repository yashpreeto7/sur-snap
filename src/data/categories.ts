import type { CategoryId, CategoryMeta } from '../types/game.ts';

export const CATEGORIES: CategoryMeta[] = [
  {
    "id": "all-india",
    "name": "All Songs Mix",
    "shortTag": "ALL",
    "subtitle": "Full 10k catalog",
    "tagline": "Bollywood, Desi, DHH, Punjabi and Global hits shuffled together",
    "accent": "#ff6b42"
  },
  {
    "id": "old-is-gold",
    "name": "Old is Gold (60s–80s)",
    "shortTag": "OLD",
    "subtitle": "Golden era",
    "tagline": "Evergreen Kishore, Lata, Asha, Rafi, Mukesh & R.D. Burman",
    "accent": "#eab308"
  },
  {
    "id": "bollywood-classics",
    "name": "90s–2000s Classics",
    "shortTag": "90S",
    "subtitle": "Retro nostalgia",
    "tagline": "Golden nostalgia & timeless soundtracks",
    "accent": "#8b5cf6"
  },
  {
    "id": "modern-bollywood",
    "name": "New & Viral Bollywood",
    "shortTag": "MOD",
    "subtitle": "2010s–present",
    "tagline": "2010s blockbusters to 2025–2026 viral Hindi hits",
    "accent": "#f59e0b"
  },
  {
    "id": "desi-pop",
    "name": "Desi Pop & Viral",
    "shortTag": "POP",
    "subtitle": "Trending hooks",
    "tagline": "Coke Studio, viral reels & Indian pop anthems",
    "accent": "#ec4899"
  },
  {
    "id": "punjabi",
    "name": "Punjabi Bangers",
    "shortTag": "PNJ",
    "subtitle": "High energy",
    "tagline": "High-energy Punjabi chart-toppers",
    "accent": "#10b981"
  },
  {
    "id": "dhh-indie",
    "name": "Desi Hip Hop",
    "shortTag": "DHH",
    "subtitle": "DHH bangers",
    "tagline": "Desi hip-hop hits, bars, cyphers & underground anthems",
    "accent": "#06b6d4"
  },
  {
    "id": "foreign-hits",
    "name": "Foreign / Global Hits",
    "shortTag": "GLB",
    "subtitle": "Worldwide top hits",
    "tagline": "80s-present global pop, hip-hop, rock and viral international anthems",
    "accent": "#d96b43"
  }
];

export const BUILTIN_PACK_COUNTS: Record<CategoryId, number> = {
  "all-india": 10095,
  "old-is-gold": 1050,
  "bollywood-classics": 1550,
  "modern-bollywood": 2500,
  "desi-pop": 1400,
  "punjabi": 845,
  "dhh-indie": 850,
  "foreign-hits": 1900
};
