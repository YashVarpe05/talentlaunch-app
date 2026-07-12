import "server-only";

import { getCareerAiContext } from "./career-memory-repository";

type CachedContext = { expiresAt: number; value: Promise<{ text: string; fingerprint: string } | null> };

const cache = new Map<string, CachedContext>();
const CACHE_TTL_MS = 30_000;

export async function getCareerAiContextForUser(userId: string): Promise<{ text: string; fingerprint: string } | null> {
  const current = cache.get(userId);
  if (current && current.expiresAt > Date.now()) return current.value;
  const value = getCareerAiContext(userId)
    .then((context) => context ? { text: context.text.slice(0, 8_000), fingerprint: context.fingerprint } : null)
    .catch(() => null);
  cache.set(userId, { expiresAt: Date.now() + CACHE_TTL_MS, value });
  void value.catch(() => cache.delete(userId));
  return value;
}

export function clearCareerAiContextCache(userId?: string): void {
  if (userId) cache.delete(userId);
  else cache.clear();
}
