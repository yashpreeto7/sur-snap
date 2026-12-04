export type SaveOneDeckId =
  | 'games'
  | 'movies-global'
  | 'movies-bollywood'
  | 'tv-shows'
  | 'anime'
  | 'music-india'
  | 'music-foreign'
  | 'music-all';

export type SaveOneSpanId = 'all' | '1980s' | '1990s' | '2000s' | '2010s' | '2020s';

export interface SaveOneDeckMeta {
  id: SaveOneDeckId;
  label: string;
  tag: string;
  group: 'games' | 'movies' | 'tv' | 'music';
  description: string;
  aspect: 'portrait' | 'square';
}

export interface SaveOneItem {
  id: string;
  title: string;
  subtitle: string;
  year: number;
  imageUrl: string;
  trackId?: number;
  fallbackQuery?: string;
}

export interface SaveOneYearBucket {
  year: number;
  items: SaveOneItem[];
}

export type SaveOneVotesMap = Record<string, Record<string, number>>;

export interface SaveOneOptionShare {
  votes: number;
  percent: number;
}

export interface DeathmatchMatch {
  matchId: string;
  roundNumber: number;
  roundLabel: string;
  left: SaveOneItem;
  right: SaveOneItem | null;
  winnerId?: string;
}

