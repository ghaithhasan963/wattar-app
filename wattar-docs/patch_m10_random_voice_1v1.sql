-- ============================================================================
-- patch_m10_random_voice_1v1.sql — أساس المطابقة الصوتية العشوائية 1-1 (Feature Flag)
-- النطاق: 1-1 فقط، بدون تكلفة إضافية، Supabase DB/Realtime فقط.
-- يتضمن: Feature Flags، طابور انتظار، مطابقة زوجية ذرّية، جلسة/غرفة مؤقتة،
-- إلغاء/تخطي، تحقق حظر، تنظيف منتهي الصلاحية.
-- ============================================================================
BEGIN;

-- ???? service_role ?????? ???? ??????? ??? admin_settings (??? patches ??????)
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---------------------------------------------------------------------------
-- 1) Feature flags في admin_settings (افتراضيًا مغلقة)
-- ---------------------------------------------------------------------------
INSERT INTO public.admin_settings (key, value, description, is_public)
VALUES
  ('feature_random_voice_1v1', 'false'::jsonb, 'تفعيل المطابقة الصوتية العشوائية 1-1', true),
  ('feature_soulmate_simple', 'false'::jsonb, 'تفعيل اقتراحات توأم الروح البسيطة داخل التطبيق', true)
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2) جدول الطابور/الجلسات
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.random_voice_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'matched', 'cancelled', 'expired', 'left')),
  partner_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  room_id uuid REFERENCES public.rooms(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  matched_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '2 minutes')
);

CREATE INDEX IF NOT EXISTS idx_random_voice_queue_status_created
  ON public.random_voice_queue(status, created_at);
CREATE INDEX IF NOT EXISTS idx_random_voice_queue_user_updated
  ON public.random_voice_queue(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_random_voice_queue_room
  ON public.random_voice_queue(room_id) WHERE room_id IS NOT NULL;

-- مستخدم واحد فقط يمكن أن يكون في حالة انتظار نشطة
CREATE UNIQUE INDEX IF NOT EXISTS uq_random_voice_queue_waiting_user
  ON public.random_voice_queue(user_id) WHERE status = 'waiting';

-- مستخدم واحد فقط يمكن أن يكون في جلسة matched نشطة مرتبطة بغرفة
CREATE UNIQUE INDEX IF NOT EXISTS uq_random_voice_queue_matched_user
  ON public.random_voice_queue(user_id) WHERE status = 'matched' AND room_id IS NOT NULL;

ALTER TABLE public.random_voice_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS random_voice_queue_select_own ON public.random_voice_queue;
CREATE POLICY random_voice_queue_select_own ON public.random_voice_queue
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- لا إدراج/تحديث مباشر من العميل؛ عبر RPCs فقط
REVOKE ALL ON TABLE public.random_voice_queue FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.random_voice_queue TO authenticated;

-- Realtime لتمكين اشتراك العميل على صف الانتظار/المطابقة
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'random_voice_queue'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.random_voice_queue;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3) مساعد: هل الميزة مفعّلة؟
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.feature_flag_enabled(p_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (SELECT CASE
      WHEN jsonb_typeof(s.value) = 'boolean' THEN (s.value #>> '{}')::boolean
      WHEN jsonb_typeof(s.value) = 'string' THEN lower(s.value #>> '{}') IN ('true', '1', 'yes', 'on')
      ELSE false
    END
    FROM public.admin_settings s
    WHERE s.key = p_key
    LIMIT 1),
    false
  );
$$;
REVOKE ALL ON FUNCTION public.feature_flag_enabled(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.feature_flag_enabled(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4) تنظيف الصفوف المنتهية
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.random_voice_cleanup()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.random_voice_queue
  SET status = 'expired', updated_at = now()
  WHERE status = 'waiting' AND expires_at < now();
END;
$$;
REVOKE ALL ON FUNCTION public.random_voice_cleanup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.random_voice_cleanup() TO authenticated;

-- ---------------------------------------------------------------------------
-- 5) الحالة الحالية للمستخدم
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.random_voice_current()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.random_voice_queue%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول أولاً';
  END IF;

  PERFORM public.random_voice_cleanup();

  SELECT * INTO v_row
  FROM public.random_voice_queue q
  WHERE q.user_id = v_uid
    AND q.status IN ('waiting', 'matched')
  ORDER BY q.updated_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'idle');
  END IF;

  -- إذا كانت الجلسة matched لكن الغرفة أُغلقت، اعتبرها منتهية
  IF v_row.status = 'matched' AND v_row.room_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = v_row.room_id AND r.status = 'closed'
    ) THEN
      UPDATE public.random_voice_queue
      SET status = 'left', updated_at = now()
      WHERE id = v_row.id;
      RETURN jsonb_build_object('status', 'idle');
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'status', v_row.status,
    'queue_id', v_row.id,
    'room_id', v_row.room_id,
    'partner_id', v_row.partner_id,
    'created_at', v_row.created_at,
    'matched_at', v_row.matched_at,
    'expires_at', v_row.expires_at
  );
END;
$$;
REVOKE ALL ON FUNCTION public.random_voice_current() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.random_voice_current() TO authenticated;

-- ---------------------------------------------------------------------------
-- 6) مغادرة/إلغاء الطابور أو الجلسة الحالية
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.random_voice_leave()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.random_voice_queue%ROWTYPE;
  v_partner public.random_voice_queue%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول أولاً';
  END IF;

  SELECT * INTO v_row
  FROM public.random_voice_queue q
  WHERE q.user_id = v_uid
    AND q.status IN ('waiting', 'matched')
  ORDER BY q.updated_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'status', 'idle');
  END IF;

  UPDATE public.random_voice_queue
  SET status = CASE WHEN v_row.status = 'waiting' THEN 'cancelled' ELSE 'left' END,
      updated_at = now()
  WHERE id = v_row.id;

  IF v_row.status = 'matched' AND v_row.partner_id IS NOT NULL THEN
    SELECT * INTO v_partner
    FROM public.random_voice_queue q
    WHERE q.user_id = v_row.partner_id
      AND q.status = 'matched'
      AND (v_row.room_id IS NULL OR q.room_id = v_row.room_id)
    ORDER BY q.updated_at DESC
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.random_voice_queue
      SET status = 'left', updated_at = now()
      WHERE id = v_partner.id;
    END IF;
  END IF;

  -- الغرفة المؤقتة تُغلق عند مغادرة أي طرف (بسيط وآمن للـ1-1)
  IF v_row.room_id IS NOT NULL THEN
    UPDATE public.rooms
    SET status = 'closed', ended_at = COALESCE(ended_at, now()), updated_at = now()
    WHERE id = v_row.room_id AND status <> 'closed';
  END IF;

  RETURN jsonb_build_object('ok', true, 'status', 'idle');
END;
$$;
REVOKE ALL ON FUNCTION public.random_voice_leave() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.random_voice_leave() TO authenticated;

-- ---------------------------------------------------------------------------
-- 7) الانضمام للطابور / المطابقة الذرّية 1-1
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.random_voice_join_queue()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user public.users%ROWTYPE;
  v_existing public.random_voice_queue%ROWTYPE;
  v_candidate public.random_voice_queue%ROWTYPE;
  v_room_id uuid;
  v_livekit_id text;
  v_now timestamptz := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول أولاً';
  END IF;

  IF NOT public.feature_flag_enabled('feature_random_voice_1v1') THEN
    RAISE EXCEPTION 'الميزة غير مفعّلة حالياً';
  END IF;

  SELECT * INTO v_user FROM public.users u WHERE u.id = v_uid FOR SHARE;
  IF NOT FOUND OR v_user.status <> 'active' OR v_user.adult_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'الحساب غير مؤهل لاستخدام المطابقة الصوتية';
  END IF;

  PERFORM public.random_voice_cleanup();

  -- جلسة/انتظار حالي؟
  SELECT * INTO v_existing
  FROM public.random_voice_queue q
  WHERE q.user_id = v_uid
    AND q.status IN ('waiting', 'matched')
  ORDER BY q.updated_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', v_existing.status,
      'queue_id', v_existing.id,
      'room_id', v_existing.room_id,
      'partner_id', v_existing.partner_id,
      'matched_at', v_existing.matched_at,
      'expires_at', v_existing.expires_at
    );
  END IF;

  -- ابحث عن منتظر آخر (ذرّي)
  SELECT * INTO v_candidate
  FROM public.random_voice_queue q
  WHERE q.status = 'waiting'
    AND q.expires_at > v_now
    AND q.user_id <> v_uid
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = v_uid AND b.blocked_id = q.user_id)
         OR (b.blocker_id = q.user_id AND b.blocked_id = v_uid)
    )
  ORDER BY q.created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    INSERT INTO public.random_voice_queue (user_id, status, expires_at)
    VALUES (v_uid, 'waiting', v_now + interval '2 minutes')
    RETURNING * INTO v_existing;

    RETURN jsonb_build_object(
      'status', 'waiting',
      'queue_id', v_existing.id,
      'room_id', null,
      'partner_id', null,
      'expires_at', v_existing.expires_at
    );
  END IF;

  -- أنشئ غرفة مؤقتة 1-1
  v_livekit_id := 'wattar_rv_' || (extract(epoch FROM v_now) * 1000)::bigint::text
    || '_' || substr(md5(random()::text || clock_timestamp()::text || v_uid::text), 1, 8);

  INSERT INTO public.rooms (
    name, description, owner_id, seat_count, is_private, has_password,
    livekit_room_id, status, category
  ) VALUES (
    'مطابقة صوتية',
    'غرفة مطابقة صوتية عشوائية 1-1',
    v_candidate.user_id, -- المالك هو المنتظر الأول لتبسيط الصلاحيات
    2,
    true,
    false,
    v_livekit_id,
    'waiting',
    'random_voice'
  )
  RETURNING id INTO v_room_id;

  -- دعوات مقبولة لكلا الطرفين لتجاوز بوابة الغرف الخاصة
  INSERT INTO public.room_invitations (room_id, sender_id, recipient_id, status)
  VALUES
    (v_room_id, v_candidate.user_id, v_uid, 'accepted'),
    (v_room_id, v_uid, v_candidate.user_id, 'accepted')
  ON CONFLICT DO NOTHING;

  -- حدّث صف المنتظر
  UPDATE public.random_voice_queue
  SET status = 'matched',
      partner_id = v_uid,
      room_id = v_room_id,
      matched_at = v_now,
      updated_at = v_now,
      expires_at = v_now + interval '30 minutes'
  WHERE id = v_candidate.id;

  -- أنشئ صف المستخدم الحالي كمطابق
  INSERT INTO public.random_voice_queue (
    user_id, status, partner_id, room_id, created_at, updated_at, matched_at, expires_at
  ) VALUES (
    v_uid, 'matched', v_candidate.user_id, v_room_id, v_now, v_now, v_now, v_now + interval '30 minutes'
  )
  RETURNING * INTO v_existing;

  RETURN jsonb_build_object(
    'status', 'matched',
    'queue_id', v_existing.id,
    'room_id', v_room_id,
    'partner_id', v_candidate.user_id,
    'matched_at', v_now,
    'expires_at', v_existing.expires_at
  );
END;
$$;
REVOKE ALL ON FUNCTION public.random_voice_join_queue() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.random_voice_join_queue() TO authenticated;

-- ---------------------------------------------------------------------------
-- 8) تجاوز ضيق لبوابة الخصوصية في غرف المطابقة العشوائية فقط
--    يسمح للمستخدم المدعو/المطابق بدخول غرفة random_voice حتى لو خصوصية
--    enter_rooms للمالك لا تسمح، دون تغيير سلوك الغرف العادية.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_room_seat(p_room_id uuid, p_seat_index smallint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_seat public.room_seats%ROWTYPE;
  v_status public.user_status;
  v_adult timestamptz;
  v_role text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول أولاً';
  END IF;
  IF p_room_id IS NULL OR p_seat_index IS NULL OR p_seat_index < 0 THEN
    RAISE EXCEPTION 'بيانات المقعد غير صالحة';
  END IF;

  IF NOT ((public.check_room_rate_limit('seat_claim', v_uid) ->> 'allowed')::boolean) THEN
    RAISE EXCEPTION 'عدد كبير من محاولات احتلال المقاعد، انتظر قليلاً ثم أعد المحاولة';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الغرفة غير موجودة';
  END IF;
  IF v_room.status = 'closed' THEN
    RAISE EXCEPTION 'الغرفة مغلقة';
  END IF;
  IF p_seat_index >= v_room.seat_count THEN
    RAISE EXCEPTION 'رقم المقعد غير صالح';
  END IF;

  SELECT u.status, u.adult_confirmed_at INTO v_status, v_adult
  FROM public.users u WHERE u.id = v_uid;
  IF NOT FOUND OR v_status <> 'active' OR v_adult IS NULL THEN
    RAISE EXCEPTION 'الحساب غير مؤهل للانضمام إلى الغرف';
  END IF;

  IF v_room.has_password AND (public.room_password_gate_open(p_room_id, v_uid) IS NOT TRUE) THEN
    RAISE EXCEPTION 'هذه الغرفة محمية بكلمة مرور';
  END IF;

  IF public.is_room_banned(p_room_id, v_uid) THEN
    RAISE EXCEPTION 'أنت محظور من هذه الغرفة';
  END IF;

  IF v_room.owner_id <> v_uid AND EXISTS (
    SELECT 1 FROM public.user_blocks b
    WHERE (b.blocker_id = v_uid AND b.blocked_id = v_room.owner_id)
       OR (b.blocker_id = v_room.owner_id AND b.blocked_id = v_uid)
  ) THEN
    RAISE EXCEPTION 'لا يمكنك الانضمام إلى غرفة هذا المستخدم';
  END IF;

  IF v_room.owner_id <> v_uid
     AND NOT public.check_privacy_permission(v_room.owner_id, 'enter_rooms', v_uid)
     AND NOT (
       v_room.category = 'random_voice'
       AND EXISTS (
         SELECT 1 FROM public.room_invitations i
         WHERE i.room_id = p_room_id AND i.recipient_id = v_uid AND i.status = 'accepted'
       )
     ) THEN
    RAISE EXCEPTION 'صاحب الغرفة لا يسمح لك بدخول غرفته';
  END IF;

  IF v_room.is_private AND v_room.owner_id <> v_uid THEN
    v_role := public.room_actor_role(p_room_id, v_uid);
    IF v_role IS NULL AND NOT EXISTS (
      SELECT 1 FROM public.room_invitations i
      WHERE i.room_id = p_room_id AND i.recipient_id = v_uid AND i.status = 'accepted'
    ) THEN
      RAISE EXCEPTION 'لا تملك صلاحية دخول هذه الغرفة';
    END IF;
  END IF;

  -- المقاعد مقفلة: الصعود يتطلب موافقة (طلب صعود) أو صلاحية إدارية
  IF v_room.seats_locked THEN
    v_role := coalesce(v_role, public.room_actor_role(p_room_id, v_uid));
    IF coalesce(v_role, '') NOT IN ('owner', 'second_admin', 'moderator', 'admin') THEN
      RAISE EXCEPTION 'المقاعد مقفلة حالياً؛ أرسل طلب صعود وانتظر موافقة الإدارة';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_seats s
    WHERE s.room_id = p_room_id AND s.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'لديك مقعد في هذه الغرفة بالفعل';
  END IF;

  UPDATE public.room_seats
     SET user_id = v_uid,
         status = 'occupied',
         is_mic_on = false,
         joined_at = now(),
         updated_at = now()
   WHERE room_id = p_room_id
     AND seat_index = p_seat_index
     AND status = 'empty'
     AND user_id IS NULL
     AND NOT is_owner_seat
  RETURNING * INTO v_seat;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'المقعد مشغول';
  END IF;

  RETURN jsonb_build_object(
    'seat_id', v_seat.id,
    'room_id', v_seat.room_id,
    'seat_index', v_seat.seat_index,
    'is_mic_on', v_seat.is_mic_on,
    'is_owner_seat', v_seat.is_owner_seat,
    'joined_at', v_seat.joined_at
  );
END;
$fn$;
REVOKE ALL ON FUNCTION public.claim_room_seat(uuid, smallint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_room_seat(uuid, smallint) TO authenticated;

COMMIT;
