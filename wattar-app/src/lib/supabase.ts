/**
 * Wattar App — عميل Supabase المشترك
 * @version 1.0.0
 */
import { Platform } from 'react-native';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  createNetworkError,
  runWithTimeout,
  statusToErrorKind,
  toNetworkError,
} from './network';

// يُقرأ من متغيرات البيئة (.env)
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://YOUR_PROJECT.supabase.co';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder';

// على الويب لا يعمل AsyncStorage أثناء SSR (لا `window`)؛ نستخدم localStorage في المتصفح
// وذاكرة مؤقتة أثناء توليد المسارات، بينما يبقى AsyncStorage هو المخزن على الجوال.
const memoryAuthStore = new Map<string, string>();

const webAuthStorage = {
  getItem: async (key: string): Promise<string | null> => {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      return window.localStorage.getItem(key);
    }
    return memoryAuthStore.get(key) ?? null;
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.setItem(key, value);
      return;
    }
    memoryAuthStore.set(key, value);
  },
  removeItem: async (key: string): Promise<void> => {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.removeItem(key);
      return;
    }
    memoryAuthStore.delete(key);
  },
};

const authStorage = Platform.OS === 'web' ? webAuthStorage : AsyncStorage;

export const supabase: SupabaseClient = createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      // شاشة callback تتبادل الكود صراحةً؛ الكشف التلقائي على الويب
      // يستهلك الـverifier قبل وصول الشاشة فيفشل التبادل الثاني.
      detectSessionInUrl: false,
      storage: authStorage,
      storageKey: 'wattar-auth',
    },
    realtime: {
      params: { eventsPerSecond: 10 },
    },
  },
);

// استدعاء Edge Function — بمهلة وإلغاء وتصنيف أخطاء (M1.3)
export async function callFunction<T = unknown>(
  name: string,
  body: unknown,
  idempotencyKey?: string,
  options: { timeoutMs?: number } = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;

  try {
    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;

    const response = await runWithTimeout(timeoutMs, (signal) =>
      fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
        },
        body: JSON.stringify(body),
        signal,
      }),
    );

    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      throw createNetworkError('server', { message: 'تعذّرت قراءة رد الخادم.' });
    }

    if (!response.ok) {
      const payload = data as { message?: string; error?: string } | null;
      const serverMessage = payload?.message ?? payload?.error;
      throw createNetworkError(statusToErrorKind(response.status), {
        message: serverMessage || undefined,
        status: response.status,
        cause: data,
      });
    }

    return data as T;
  } catch (error) {
    throw toNetworkError(error);
  }
}

// رفع صورة إلى Supabase Storage (يعمل مع React Native عبر base64)
export async function uploadImage(uri: string, bucket: string, pathPrefix: string): Promise<string> {
  // قراءة الملف كـ base64
  const base64Data = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const fileExt = uri.split('.').pop()?.toLowerCase() ?? 'jpg';
  const mimeType = fileExt === 'png' ? 'image/png' : 'image/jpeg';
  const filePath = `${pathPrefix}_${Date.now()}.${fileExt}`;

  // تحويل base64 إلى ArrayBuffer
  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const { error } = await supabase.storage
    .from(bucket)
    .upload(filePath, bytes.buffer, {
      contentType: mimeType,
      upsert: true,
    });

  if (error) throw new Error(`فشل رفع الصورة: ${error.message}`);

  const { data: { publicUrl } } = supabase.storage
    .from(bucket)
    .getPublicUrl(filePath);

  return publicUrl;
}

export async function uploadPrivateMedia(
  uri: string,
  bucket: string,
  path: string,
  contentType: string,
  maxBytes: number,
): Promise<string> {
  if (path.startsWith('/') || path.split('/').includes('..')) {
    throw new Error('مسار الملف غير صالح');
  }
  const fileInfo = await FileSystem.getInfoAsync(uri);
  if (!fileInfo.exists || !fileInfo.size) throw new Error('تعذر قراءة ملف الوسائط');
  if (fileInfo.size > maxBytes) throw new Error('حجم الملف أكبر من الحد المسموح');

  const base64Data = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  const { error } = await supabase.storage.from(bucket).upload(path, bytes.buffer, {
    contentType,
    upsert: false,
  });
  if (error) throw new Error(`تعذر رفع الوسائط: ${error.message}`);
  return path;
}
