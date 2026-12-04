import type { IncomingMessage, ServerResponse } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonBody, sendJson } from '../importPlaylistHandler.ts';
import type { SaveOneVotesMap } from '../../src/types/saveOne.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_VOTES_FILE = path.resolve(__dirname, '..', 'data', 'save-one-votes.json');

const VALID_DECK_IDS = new Set([
  'games',
  'movies-global',
  'movies-bollywood',
  'tv-shows',
  'anime',
  'music-india',
  'music-foreign',
  'music-all',
]);

export interface SaveOneVoteStore {
  getDeckVotes: (deckId: string) => Promise<{
    deckId: string;
    countsByYear: SaveOneVotesMap;
    totalVotes: number;
  }>;
  recordVote: (
    deckId: string,
    year: number,
    optionId: string,
    voterId?: string,
  ) => Promise<{
    deckId: string;
    year: string;
    yearCounts: Record<string, number>;
    totalYearVotes: number;
    alreadyVoted: boolean;
  }>;
}

interface PersistedVoteData {
  counts?: Record<string, SaveOneVotesMap>;
  voters?: Record<string, string[]>;
}

export function createSaveOneVoteStore(persistPath = DEFAULT_VOTES_FILE): SaveOneVoteStore {
  let loaded = false;
  let state: Record<string, SaveOneVotesMap> = {};
  const votersByScope = new Map<string, Set<string>>();
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  async function ensureLoaded(): Promise<void> {
    if (loaded) return;
    loaded = true;
    try {
      const raw = await readFile(persistPath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as PersistedVoteData & Record<string, SaveOneVotesMap>;
        if (obj.counts && typeof obj.counts === 'object') {
          state = obj.counts;
          if (obj.voters && typeof obj.voters === 'object') {
            for (const [scope, list] of Object.entries(obj.voters)) {
              if (Array.isArray(list)) {
                votersByScope.set(scope, new Set(list));
              }
            }
          }
        } else {
          state = obj;
        }
      }
    } catch {
      state = {};
    }
  }

  function scheduleFlush(): void {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void persistNow();
    }, 250);
  }

  async function persistNow(): Promise<void> {
    try {
      await mkdir(path.dirname(persistPath), { recursive: true });
      const votersObj: Record<string, string[]> = {};
      for (const [scope, set] of votersByScope.entries()) {
        votersObj[scope] = [...set];
      }
      await writeFile(
        persistPath,
        JSON.stringify({ counts: state, voters: votersObj }),
        'utf8',
      );
    } catch (err) {
      console.error('Failed to flush Save One votes:', err);
    }
  }

  return {
    async getDeckVotes(deckId: string) {
      await ensureLoaded();
      const countsByYear = state[deckId] ?? {};
      let totalVotes = 0;
      for (const yearMap of Object.values(countsByYear)) {
        for (const count of Object.values(yearMap)) {
          totalVotes += count;
        }
      }
      return { deckId, countsByYear, totalVotes };
    },

    async recordVote(deckId: string, year: number, optionId: string, voterId?: string) {
      await ensureLoaded();
      const yearKey = String(year);
      if (!state[deckId]) state[deckId] = {};
      if (!state[deckId][yearKey]) state[deckId][yearKey] = {};

      const cleanVoter = typeof voterId === 'string' ? voterId.trim() : '';
      const scopeKey = `${deckId}:${yearKey}`;
      let alreadyVoted = false;

      if (cleanVoter) {
        const voters = votersByScope.get(scopeKey) ?? new Set<string>();
        if (voters.has(cleanVoter)) {
          alreadyVoted = true;
        } else {
          voters.add(cleanVoter);
          votersByScope.set(scopeKey, voters);
        }
      }

      if (!alreadyVoted) {
        const nextCount = (state[deckId][yearKey][optionId] ?? 0) + 1;
        state[deckId][yearKey][optionId] = nextCount;
        scheduleFlush();
      }

      let totalYearVotes = 0;
      for (const count of Object.values(state[deckId][yearKey])) {
        totalYearVotes += count;
      }

      return {
        deckId,
        year: yearKey,
        yearCounts: { ...state[deckId][yearKey] },
        totalYearVotes,
        alreadyVoted,
      };
    },
  };
}

const defaultStore = createSaveOneVoteStore();

export async function handleSaveOneVotesRequest(
  req: IncomingMessage,
  res: ServerResponse,
  parsedUrl: URL,
  store: SaveOneVoteStore = defaultStore,
): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (parsedUrl.pathname === '/api/save-one/votes' && req.method === 'GET') {
    const deckId = parsedUrl.searchParams.get('deck')?.trim() ?? '';
    if (!VALID_DECK_IDS.has(deckId)) {
      sendJson(res, 400, { error: 'Invalid or missing Save One deck parameter.' });
      return;
    }
    const result = await store.getDeckVotes(deckId);
    sendJson(res, 200, result);
    return;
  }

  if (parsedUrl.pathname === '/api/save-one/vote' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const deckId = typeof body.deckId === 'string' ? body.deckId.trim() : '';
      const year = typeof body.year === 'number' ? Math.floor(body.year) : Number(body.year);
      const optionId = typeof body.optionId === 'string' ? body.optionId.trim() : '';
      const voterId = typeof body.voterId === 'string' ? body.voterId.trim().slice(0, 64) : undefined;

      if (!VALID_DECK_IDS.has(deckId)) {
        sendJson(res, 400, { error: 'Invalid deckId.' });
        return;
      }
      if (!Number.isInteger(year) || year < 1950 || year > 2030) {
        sendJson(res, 400, { error: 'Invalid year.' });
        return;
      }
      if (!optionId || optionId.length > 80) {
        sendJson(res, 400, { error: 'Invalid optionId.' });
        return;
      }

      const result = await store.recordVote(deckId, year, optionId, voterId);
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 400, {
        error: err instanceof Error ? err.message : 'Invalid vote request.',
      });
    }
    return;
  }

  res.setHeader('Allow', 'GET, POST, OPTIONS');
  sendJson(res, 405, { error: 'Method not allowed.' });
}

