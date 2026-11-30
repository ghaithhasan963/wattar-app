import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// اختبارات الوحدة تستورد وحدات من `src` عبر الاختصار نفسه المستخدم في التطبيق.
// نستخدم تعبيراً نمطياً حتى لا يلتقط الاختصار حزم مثل `@supabase/*`.
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@\//,
        replacement: `${fileURLToPath(new URL('./src/', import.meta.url))}`,
      },
    ],
  },
});
