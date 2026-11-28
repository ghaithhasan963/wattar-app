import { supabase } from './supabase';

const cache = new Map<string, { value: boolean; at: number }>();
const TTL_MS = 60_000;

export async function getPublicFeatureFlag(key: string): Promise<boolean> {
  const now = Date.now();
  const cached = cache.get(key);
  if (cached && now - cached.at < TTL_MS) return cached.value;

  const { data, error } = await supabase
    .from('admin_settings')
    .select('value')
    .eq('key', key)
    .eq('is_public', true)
    .maybeSingle();

  if (error) {
    console.warn('[Wattar] feature flag read failed', key, error.message);
    return cached?.value ?? false;
  }

  const raw = data?.value;
  const value =
    typeof raw === 'boolean'
      ? raw
      : typeof raw === 'string'
        ? ['true', '1', 'yes', 'on'].includes(raw.toLowerCase())
        : false;

  cache.set(key, { value, at: now });
  return value;
}

export function clearFeatureFlagCache(key?: string) {
  if (key) cache.delete(key);
  else cache.clear();
}
