-- ============================================================
-- patch_m10_room_auto_messages.sql
-- M10.1: رسائل نظام مجدولة ومحفوظة في قاعدة البيانات + توأم الروح
--
-- 1) يضيف system_kind إلى room_messages لتمييز رسائل النظام الآلية ومنع التكرار.
-- 2) emit_room_auto_messages(): تُدرج رسائل احترام/مراقبة/تشجيع في الغرف النشطة
--    كل 8 دقائق كحد أدنى لكل غرفة، وتكتشف "توأم الروح" (تبادل هدايا متبادل في
--    نفس الغرفة) وتعلنها مرة واحدة لكل زوج في الغرفة ضمن 24 ساعة.
-- 3) جدولة pg_cron كل 5 دقائق.
-- ============================================================
BEGIN;

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ------------------------------------------------------------
-- 1) تمييز رسائل النظام الآلية
-- ------------------------------------------------------------
ALTER TABLE public.room_messages
  ADD COLUMN IF NOT EXISTS system_kind text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'room_messages_system_kind_check'
      AND conrelid = 'public.room_messages'::regclass
  ) THEN
    ALTER TABLE public.room_messages
      ADD CONSTRAINT room_messages_system_kind_check
      CHECK (
        system_kind IS NULL OR system_kind IN (
          'respect', 'monitoring', 'encouragement', 'soulmate'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_room_messages_room_auto_recent
  ON public.room_messages (room_id, created_at DESC)
  WHERE system_kind IS NOT NULL;

COMMENT ON COLUMN public.room_messages.system_kind IS
  'نوع رسالة النظام الآلية (respect/monitoring/encouragement/soulmate)؛ NULL للرسائل العادية أو رسائل النظام اليدوية.';

-- ------------------------------------------------------------
-- 2) سجل إعلانات توأم الروح (منع التكرار لكل زوج/غرفة)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.room_soulmate_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_a uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_b uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT room_soulmate_announcements_pair_order CHECK (user_a < user_b),
  CONSTRAINT room_soulmate_announcements_distinct_users CHECK (user_a <> user_b)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_room_soulmate_announcements_pair_recent
  ON public.room_soulmate_announcements (room_id, user_a, user_b);

CREATE INDEX IF NOT EXISTS idx_room_soulmate_announcements_room_created
  ON public.room_soulmate_announcements (room_id, created_at DESC);

ALTER TABLE public.room_soulmate_announcements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.room_soulmate_announcements FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.room_soulmate_announcements TO service_role;

-- ------------------------------------------------------------
-- 3) مُولّد الرسائل الآلية
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.emit_room_auto_messages()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_room record;
  v_last_auto timestamptz;
  v_kind text;
  v_message text;
  v_inserted integer := 0;
  v_soulmates integer := 0;
  v_pair record;
  v_name_a text;
  v_name_b text;
  v_recent_soulmate timestamptz;
  v_cycle integer;
BEGIN
  -- التعامل مع الغرف النشطة فقط (waiting/live)
  FOR v_room IN
    SELECT r.id, r.owner_id
    FROM public.rooms r
    WHERE r.status IN ('waiting', 'live')
      AND r.owner_id IS NOT NULL
  LOOP
    -- آخر رسالة نظام آلية في هذه الغرفة
    SELECT max(m.created_at) INTO v_last_auto
    FROM public.room_messages m
    WHERE m.room_id = v_room.id
      AND m.system_kind IN ('respect', 'monitoring', 'encouragement');

    IF v_last_auto IS NULL OR v_last_auto < now() - interval '8 minutes' THEN
      -- اختيار النوع بالتناوب بناءً على عدد الرسائل الآلية السابقة في الغرفة
      SELECT count(*)::int INTO v_cycle
      FROM public.room_messages m
      WHERE m.room_id = v_room.id
        AND m.system_kind IN ('respect', 'monitoring', 'encouragement');

      v_kind := CASE (v_cycle % 3)
        WHEN 0 THEN 'respect'
        WHEN 1 THEN 'monitoring'
        ELSE 'encouragement'
      END;

      v_message := CASE v_kind
        WHEN 'respect' THEN (ARRAY[
          'تواصلوا باحترام ولطف — مجتمع وتر يرحّب بالجميع 🤍',
          'الكلمة الطيبة تصنع فرقاً. خلّوا الحوار راقياً وممتعاً.',
          'احترامنا لبعض هو أجمل ما في مجتمع وتر.'
        ])[1 + (v_cycle / 3 % 3)]
        WHEN 'monitoring' THEN (ARRAY[
          'فريق وتر يراقب الغرف لضمان بيئة آمنة ومريحة للجميع.',
          'أي إساءة أو مخالفة؟ استخدموا الإبلاغ وسنتعامل معها فوراً.',
          'سلامتكم أولوية — نتابع الغرف باستمرار للحفاظ على جودة المجتمع.'
        ])[1 + (v_cycle / 3 % 3)]
        ELSE (ARRAY[
          'استمتعوا بوقتكم! شاركوا لحظات جميلة ودعموا بعضكم 🎶',
          'تشجيعكم لبعض يصنع أجواء رائعة — استمروا بالإيجابية!',
          'كل صوت هنا له قيمة. شاركوا، تفاعلوا، واستمتعوا بالجلسة ✨'
        ])[1 + (v_cycle / 3 % 3)]
      END;

      INSERT INTO public.room_messages (room_id, user_id, message, is_system, system_kind)
      VALUES (v_room.id, v_room.owner_id, v_message, true, v_kind);

      v_inserted := v_inserted + 1;
    END IF;

    -- --------------------------------------------------------
    -- توأم الروح: تبادل هدايا متبادل داخل نفس الغرفة
    -- --------------------------------------------------------
    FOR v_pair IN
      WITH room_gifts AS (
        SELECT DISTINCT gt.from_user_id, gt.to_user_id
        FROM public.gift_transactions gt
        WHERE gt.room_id = v_room.id
          AND gt.from_user_id IS NOT NULL
          AND gt.to_user_id IS NOT NULL
          AND gt.from_user_id <> gt.to_user_id
          AND gt.created_at > now() - interval '7 days'
      ),
      reciprocal AS (
        SELECT
          LEAST(a.from_user_id, a.to_user_id) AS user_a,
          GREATEST(a.from_user_id, a.to_user_id) AS user_b
        FROM room_gifts a
        JOIN room_gifts b
          ON b.from_user_id = a.to_user_id
         AND b.to_user_id = a.from_user_id
        WHERE a.from_user_id < a.to_user_id
      )
      SELECT DISTINCT rcp.user_a, rcp.user_b
      FROM reciprocal rcp
      -- تجنب تكرار الإعلان لنفس الزوج في نفس الغرفة خلال 24 ساعة
      WHERE NOT EXISTS (
        SELECT 1
        FROM public.room_soulmate_announcements sa
        WHERE sa.room_id = v_room.id
          AND sa.user_a = rcp.user_a
          AND sa.user_b = rcp.user_b
          AND sa.created_at > now() - interval '24 hours'
      )
      LIMIT 3
    LOOP
      SELECT coalesce(nullif(trim(u.display_name), ''), nullif(trim(u.username), ''), 'عضو')
        INTO v_name_a
        FROM public.users u WHERE u.id = v_pair.user_a;
      SELECT coalesce(nullif(trim(u.display_name), ''), nullif(trim(u.username), ''), 'عضو')
        INTO v_name_b
        FROM public.users u WHERE u.id = v_pair.user_b;

      -- سجّل الإعلان أولاً (upsert-safe عبر فهرس فريد) لتجنب السباق
      INSERT INTO public.room_soulmate_announcements (room_id, user_a, user_b, created_at)
      VALUES (v_room.id, v_pair.user_a, v_pair.user_b, now())
      ON CONFLICT (room_id, user_a, user_b)
      DO UPDATE SET created_at = EXCLUDED.created_at
      WHERE public.room_soulmate_announcements.created_at <= now() - interval '24 hours';

      IF FOUND THEN
        INSERT INTO public.room_messages (room_id, user_id, message, is_system, system_kind)
        VALUES (
          v_room.id,
          v_room.owner_id,
          '✨ توأم روح! ' || coalesce(v_name_a, 'عضو') || ' و ' || coalesce(v_name_b, 'عضو') || ' يتبادلان التقدير والهدايا بروح جميلة.',
          true,
          'soulmate'
        );
        v_soulmates := v_soulmates + 1;
      END IF;
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'auto_messages_inserted', v_inserted,
    'soulmate_announcements', v_soulmates,
    'ran_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.emit_room_auto_messages() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.emit_room_auto_messages() TO service_role;

COMMENT ON FUNCTION public.emit_room_auto_messages() IS
  'M10.1: يدرج رسائل احترام/مراقبة/تشجيع مجدولة في الغرف النشطة ويعلن توأم الروح عند تبادل الهدايا المتبادل.';

-- ------------------------------------------------------------
-- 4) جدولة pg_cron
-- ------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wattar-room-auto-messages') THEN
    PERFORM cron.unschedule('wattar-room-auto-messages');
  END IF;
END $$;

SELECT cron.schedule(
  'wattar-room-auto-messages',
  '*/5 * * * *',
  'SELECT public.emit_room_auto_messages();'
);

SELECT set_config('request.jwt.claims', '', true);

COMMIT;
