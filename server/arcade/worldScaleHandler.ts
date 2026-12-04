import type { IncomingMessage, ServerResponse } from 'node:http';
import { sendJson } from '../importPlaylistHandler.ts';
import type { ScaleDuelItem } from '../../src/utils/arcade/scaleDuelEngine.ts';

const WORLD_COUNTRIES_URL =
  'https://cdn.jsdelivr.net/npm/world-countries@5.0.0/countries.json';
const WORLD_BANK_POP_URL =
  'https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?date=2023&format=json&per_page=350';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

export interface WorldCountryEntry {
  cca2?: string;
  cca3?: string;
  name?: { common?: string };
  region?: string;
  capital?: string[];
  area?: number;
  borders?: string[];
}

export interface WorldBankPopRow {
  countryiso3code?: string;
  date?: string;
  value?: number | null;
}

let cachedResponse: {
  items: ScaleDuelItem[];
  countryCount: number;
  fetchedAt: string;
  expiresAt: number;
} | null = null;

let inflightFetch: Promise<{
  items: ScaleDuelItem[];
  countryCount: number;
  fetchedAt: string;
}> | null = null;

function iso2ToFlagEmoji(iso2: string): string {
  const clean = iso2.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean)) return '🌍';
  return String.fromCodePoint(
    127397 + clean.charCodeAt(0),
    127397 + clean.charCodeAt(1),
  );
}

/**
 * Normalizes ~250 world countries + live World Bank population rows into Scale Duel items.
 */
export function buildWorldScaleItemsFromPayloads(
  countries: WorldCountryEntry[],
  popRows: WorldBankPopRow[],
): { items: ScaleDuelItem[]; countryCount: number } {
  const popByIso3 = new Map<string, { value: number; year: string }>();
  for (const row of popRows) {
    if (
      row.countryiso3code &&
      typeof row.value === 'number' &&
      Number.isFinite(row.value) &&
      row.value > 0
    ) {
      popByIso3.set(row.countryiso3code.toUpperCase(), {
        value: Math.round(row.value),
        year: row.date ?? '2023',
      });
    }
  }

  const items: ScaleDuelItem[] = [];
  const includedIso3 = new Set<string>();

  for (const country of countries) {
    const iso3 = country.cca3?.toUpperCase();
    const name = country.name?.common?.trim();
    if (!iso3 || !name) continue;

    const flag = country.cca2 ? iso2ToFlagEmoji(country.cca2) : '🌍';
    const region = country.region?.trim() || 'World';
    const capital = country.capital?.[0]?.trim();
    const baseSubtitle = capital ? `${region} · Capital: ${capital}` : region;
    const label = `${flag} ${name}`;

    const pop = popByIso3.get(iso3);
    if (pop) {
      includedIso3.add(iso3);
      items.push({
        id: `${iso3}-population`,
        label,
        subtitle: `${baseSubtitle} (${pop.year})`,
        deck: 'population',
        metricId: 'population',
        unit: 'people',
        value: pop.value,
      });
    }

    if (typeof country.area === 'number' && Number.isFinite(country.area) && country.area > 0) {
      includedIso3.add(iso3);
      items.push({
        id: `${iso3}-area`,
        label,
        subtitle: baseSubtitle,
        deck: 'area',
        metricId: 'area',
        unit: 'km²',
        value: Math.round(country.area),
      });
    }

    if (Array.isArray(country.borders) && country.borders.length > 0) {
      includedIso3.add(iso3);
      items.push({
        id: `${iso3}-borders`,
        label,
        subtitle: baseSubtitle,
        deck: 'borders',
        metricId: 'borders',
        unit: 'land borders',
        value: country.borders.length,
      });
    }
  }

  return { items, countryCount: includedIso3.size };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8_000): Promise<T> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return (await res.json()) as T;
}

async function loadLiveWorldScaleData(): Promise<{
  items: ScaleDuelItem[];
  countryCount: number;
  fetchedAt: string;
}> {
  const now = Date.now();
  if (cachedResponse && now < cachedResponse.expiresAt) {
    return {
      items: cachedResponse.items,
      countryCount: cachedResponse.countryCount,
      fetchedAt: cachedResponse.fetchedAt,
    };
  }
  if (inflightFetch) {
    return inflightFetch;
  }

  inflightFetch = (async () => {
    try {
      const [countries, popResult] = await Promise.all([
        fetchJsonWithTimeout<WorldCountryEntry[]>(WORLD_COUNTRIES_URL, 8_000),
        fetchJsonWithTimeout<[unknown, WorldBankPopRow[]?]>(WORLD_BANK_POP_URL, 6_000).catch(
          () => [null, []] as [unknown, WorldBankPopRow[]],
        ),
      ]);

      const popRows = Array.isArray(popResult) && Array.isArray(popResult[1]) ? popResult[1] : [];
      const normalized = buildWorldScaleItemsFromPayloads(countries, popRows);
      if (normalized.items.length < 50) {
        throw new Error('Insufficient country records returned from upstream API.');
      }

      const fetchedAt = new Date().toISOString();
      cachedResponse = {
        ...normalized,
        fetchedAt,
        expiresAt: Date.now() + CACHE_TTL_MS,
      };
      return { ...normalized, fetchedAt };
    } finally {
      inflightFetch = null;
    }
  })();

  return inflightFetch;
}

export async function getWorldScaleItems(): Promise<ScaleDuelItem[]> {
  const data = await loadLiveWorldScaleData();
  return data.items;
}

export async function handleWorldScaleRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  try {
    const data = await loadLiveWorldScaleData();
    sendJson(res, 200, {
      source: 'World Bank & World Countries Live API',
      countryCount: data.countryCount,
      fetchedAt: data.fetchedAt,
      items: data.items,
    });
  } catch (err) {
    sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Failed to fetch live country facts.',
    });
  }
}
