/**
 * Wattar Admin — عميل Supabase المشترك
 * @version 1.0.0
 */
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Missing Supabase env vars. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY');
}

export const supabase: SupabaseClient = createClient(
  supabaseUrl ?? 'http://localhost:54321',
  supabaseAnonKey ?? 'placeholder',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      storageKey: 'wattar-admin-auth',
    },
  },
);

// مساعد استدعاء Edge Function
export async function callFunction<T = unknown>(
  name: string,
  body: unknown,
  options: { method?: 'POST' | 'GET'; idempotencyKey?: string } = {},
): Promise<T> {
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;

  const response = await fetch(`${supabaseUrl}/functions/v1/${name}`, {
    method: options.method ?? 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(options.idempotencyKey ? { 'X-Idempotency-Key': options.idempotencyKey } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: options.method === 'GET' ? undefined : JSON.stringify(body),
  });

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    // استجابة غير JSON (صفحة بوابة/502 HTML مثلاً) — رسالة مقروءة بدل SyntaxError غامض.
    if (!response.ok) {
      throw new Error(`فشل الاتصال بخدمة ${name} (HTTP ${response.status}).`);
    }
    throw new Error(`استجابة غير صالحة من خدمة ${name}.`);
  }

  if (!response.ok) {
    const errData = data as { message?: unknown; error?: unknown } | null;
    const message = errData?.message ?? errData?.error;
    const text = typeof message === 'string' && message.trim()
      ? message
      : typeof message === 'object' && message !== null
        ? JSON.stringify(message)
        : `فشل تنفيذ الإجراء (HTTP ${response.status}).`;
    throw new Error(text);
  }

  return data as T;
}
