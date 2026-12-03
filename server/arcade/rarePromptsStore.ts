import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RarePrompt } from '../../src/utils/arcade/deepDiveEngine.ts';

let cachedPrompts: RarePrompt[] | null = null;

function resolveRarePromptsPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, '..', '..', 'src', 'data', 'arcade', 'rare-prompts.json');
}

export function loadServerRarePrompts(): RarePrompt[] {
  if (cachedPrompts) {
    return cachedPrompts;
  }
  const raw = readFileSync(resolveRarePromptsPath(), 'utf8');
  cachedPrompts = JSON.parse(raw) as RarePrompt[];
  return cachedPrompts;
}

export function pickRandomRarePrompt(
  excludeIds: ReadonlySet<string> = new Set(),
  rng: () => number = Math.random,
): RarePrompt {
  const all = loadServerRarePrompts();
  const remaining = all.filter((p) => !excludeIds.has(p.id));
  const pool = remaining.length > 0 ? remaining : all;
  return pool[Math.floor(rng() * pool.length)];
}
