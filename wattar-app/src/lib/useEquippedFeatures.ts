/**
 * Wattar — المميزات المفعّلة للمستخدم الحالي.
 * تُجلب مرة واحدة وتُخزّن في ذاكرة الوحدة لتشاركها كل الشاشات
 * (الشات، المجموعة، الملف الشخصي، الغرف) دون نداءات متكررة.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { getFeatureByKey, type StoreFeature } from './storeFeatures';

export interface EquippedState {
  /** إطار الأفاتار المفعّل */
  frame: StoreFeature | null;
  /** لون فقاعة الرسائل المفعّل */
  bubble: StoreFeature | null;
  /** تأثير الدخول المفعّل */
  entry: StoreFeature | null;
  /** كل المفاتيح المفعّلة (صلاحيات + شكلية) */
  keys: string[];
  ready: boolean;
}

interface CacheEntry {
  /** نربط الذاكرة بالمستخدم حتى لا يرث حساب جديد مميزات الحساب السابق بعد الخروج. */
  userId: string | null;
  state: EquippedState;
  fetchedAt: number;
}

const TTL_MS = 60_000;

let cache: CacheEntry | null = null;
let inflight: Promise<EquippedState> | null = null;

const EMPTY: EquippedState = { frame: null, bubble: null, entry: null, keys: [], ready: false };

async function loadEquipped(): Promise<EquippedState> {
  try {
    const { data, error } = await supabase.rpc('list_my_features');
    if (error) throw error;
    const rows = (data ?? []) as { feature_key: string; equipped: boolean }[];
    const equippedKeys = rows.filter((row) => row.equipped).map((row) => String(row.feature_key));
    const byKey = (category: string): StoreFeature | null => {
      for (const key of equippedKeys) {
        const feature = getFeatureByKey(key);
        if (feature && feature.category === category) return feature;
      }
      return null;
    };
    return {
      frame: byKey('frames'),
      bubble: byKey('bubbles'),
      entry: byKey('entry'),
      keys: equippedKeys,
      ready: true,
    };
  } catch {
    // الرقعة غير مطبقة أو لا جلسة — نعيد جاهزية بلا مميزات
    return { frame: null, bubble: null, entry: null, keys: [], ready: true };
  }
}

async function getEquipped(force = false): Promise<EquippedState> {
  const { data: { session } } = await supabase.auth.getSession();
  const userId = session?.user?.id ?? null;
  if (!force && cache && cache.userId === userId && Date.now() - cache.fetchedAt < TTL_MS) return cache.state;
  if (!inflight) {
    inflight = loadEquipped()
      .then((state) => {
        cache = { userId, state, fetchedAt: Date.now() };
        return state;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** إبطال الذاكرة بعد شراء/تفعيل في المتجر حتى تنعكس فوراً على باقي الشاشات. */
export function invalidateEquippedFeatures(): void {
  cache = null;
}

export function useEquippedFeatures(): EquippedState & { reload: () => void } {
  const [state, setState] = useState<EquippedState>(cache?.state ?? EMPTY);

  const reload = useCallback(() => {
    void getEquipped(true).then(setState);
  }, []);

  useEffect(() => {
    let mounted = true;
    void getEquipped().then((result) => {
      if (mounted) setState(result);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return { ...state, reload };
}
