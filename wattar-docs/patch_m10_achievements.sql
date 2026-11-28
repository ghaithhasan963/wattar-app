-- ============================================================
-- patch_m10_achievements.sql
-- M10.1 / M9.6: نظام الإنجازات (شارات إنجاز مشتقة من نشاط المستخدم)
--   1) جدول كتالوج `achievements` (مفتاح/عنوان/وصف/رمز/مقياس/هدف/ترتيب/تفعيل).
--   2) `user_achievement_metrics(uuid)`: يحسب قيم كل المقاييس من البيانات الفعلية.
--   3) `get_my_achievements()`: كل الإنجازات مع التقدم والحالة.
--   4) `get_user_achievements(uuid)`: إنجازات مستخدم آخر (المفتوحة فقط) مع احترام الخصوصية.
-- الإنجازات مشتقة (لا تُمنح صفوفاً) فلا حاجة لزمناد أو مهام خلفية، وتتحدّث فوراً.
-- ============================================================
BEGIN;

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ------------------------------------------------------------
-- 1) كتالوج الإنجازات
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  emoji text NOT NULL DEFAULT '🏅',
  metric text NOT NULL,
  target bigint NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT achievements_key_check CHECK (key ~ '^[a-z0-9_]{3,40}$'),
  CONSTRAINT achievements_target_check CHECK (target > 0),
  CONSTRAINT achievements_metric_check CHECK (
    metric IN (
      'gifts_sent', 'gifts_received', 'level', 'xp', 'stories',
      'rooms_hosted', 'followers', 'vip_member', 'loyalty_best_streak', 'bag_gifts'
    )
  )
);

CREATE INDEX IF NOT EXISTS achievements_active_sort
  ON public.achievements (is_active, sort_order, target);

ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.achievements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.achievements TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.achievements TO authenticated;
GRANT ALL ON public.achievements TO service_role;

DROP POLICY IF EXISTS achievements_public_read ON public.achievements;
CREATE POLICY achievements_public_read ON public.achievements
  FOR SELECT TO anon, authenticated
  USING (is_active OR public.is_admin());

DROP POLICY IF EXISTS achievements_admin_write ON public.achievements;
CREATE POLICY achievements_admin_write ON public.achievements
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.achievements_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_achievements_updated_at ON public.achievements;
CREATE TRIGGER trg_achievements_updated_at
  BEFORE UPDATE ON public.achievements
  FOR EACH ROW EXECUTE FUNCTION public.achievements_touch();

-- ------------------------------------------------------------
-- 2) حساب مقاييس الإنجاز لمستخدم
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.user_achievement_metrics(p_user_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'gifts_sent', coalesce(u.total_gifts_sent, 0),
    'gifts_received', coalesce(u.total_gifts_received, 0),
    'level', coalesce(u.level, 1),
    'xp', coalesce(u.experience_points, 0),
    'stories', (
      SELECT count(*) FROM public.stories s
      WHERE s.user_id = u.id AND s.expires_at > now()
    ),
    'rooms_hosted', (
      SELECT count(*) FROM public.rooms r WHERE r.owner_id = u.id
    ),
    'followers', (
      SELECT count(*) FROM public.user_follows f WHERE f.followed_id = u.id
    ),
    'vip_member', CASE WHEN EXISTS (
      SELECT 1 FROM public.vip_subscriptions v
      WHERE v.user_id = u.id AND v.status = 'active' AND v.expires_at > now()
    ) THEN 1 ELSE 0 END,
    'loyalty_best_streak', coalesce((
      SELECT l.best_streak FROM public.loyalty_streaks l WHERE l.user_id = u.id
    ), 0),
    'bag_gifts', coalesce((
      SELECT sum(b.quantity) FROM public.user_gift_bag b WHERE b.user_id = u.id
    ), 0)
  )
  FROM public.users u
  WHERE u.id = p_user_id;
$$;

REVOKE ALL ON FUNCTION public.user_achievement_metrics(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_achievement_metrics(uuid) TO service_role;

-- ------------------------------------------------------------
-- 3) إنجازاتي: القائمة الكاملة مع التقدم
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_achievements()
RETURNS TABLE (
  key text,
  title text,
  description text,
  emoji text,
  metric text,
  target bigint,
  current_value bigint,
  unlocked boolean,
  sort_order integer
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_metrics jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_metrics := public.user_achievement_metrics(v_uid);
  IF v_metrics IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT a.key,
           a.title,
           a.description,
           a.emoji,
           a.metric,
           a.target,
           greatest(0, coalesce((v_metrics ->> a.metric)::bigint, 0)) AS current_value,
           greatest(0, coalesce((v_metrics ->> a.metric)::bigint, 0)) >= a.target AS unlocked,
           a.sort_order
    FROM public.achievements a
    WHERE a.is_active
    ORDER BY a.sort_order, a.target, a.key;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_achievements() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_achievements() TO authenticated, service_role;

-- ------------------------------------------------------------
-- 4) إنجازات مستخدم آخر (المفتوحة فقط) مع احترام الخصوصية
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_user_achievements(p_user_id uuid)
RETURNS TABLE (
  key text,
  title text,
  description text,
  emoji text,
  target bigint,
  sort_order integer
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_target public.users%ROWTYPE;
  v_metrics jsonb;
  v_is_friend boolean;
BEGIN
  IF v_uid IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_target FROM public.users WHERE id = p_user_id;
  IF NOT FOUND OR v_target.status <> 'active' THEN
    RETURN;
  END IF;

  IF v_uid <> p_user_id AND v_target.profile_visibility = 'friends' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.user_follows f1
      JOIN public.user_follows f2
        ON f2.follower_id = p_user_id AND f2.followed_id = v_uid
      WHERE f1.follower_id = v_uid AND f1.followed_id = p_user_id
    ) INTO v_is_friend;
    IF NOT coalesce(v_is_friend, false) THEN
      RETURN;
    END IF;
  END IF;

  v_metrics := public.user_achievement_metrics(p_user_id);
  IF v_metrics IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT a.key, a.title, a.description, a.emoji, a.target, a.sort_order
    FROM public.achievements a
    WHERE a.is_active
      AND greatest(0, coalesce((v_metrics ->> a.metric)::bigint, 0)) >= a.target
    ORDER BY a.sort_order, a.target, a.key;
END;
$$;

REVOKE ALL ON FUNCTION public.get_user_achievements(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_achievements(uuid) TO authenticated, service_role;

-- ------------------------------------------------------------
-- 5) بذور الإنجازات
-- ------------------------------------------------------------
INSERT INTO public.achievements (key, title, description, emoji, metric, target, sort_order, is_active)
VALUES
  ('first_gift',      'أول هدية',          'أرسل أول هدية داخل Wattar.',                       '🎁', 'gifts_sent',          1,     10, true),
  ('gift_sender_10',  'سخي',               'أرسل 10 هدايا.',                                  '💝', 'gifts_sent',          10,    20, true),
  ('gift_sender_100', 'كريم القلوب',       'أرسل 100 هدية.',                                  '👑', 'gifts_sent',          100,   30, true),
  ('first_received',  'محبوب',             'استقبل أول هدية.',                                '💫', 'gifts_received',      1,     40, true),
  ('received_50',     'نجم الغرفة',        'استقبل 50 هدية.',                                 '🌟', 'gifts_received',      50,    50, true),
  ('level_5',         'صاعد',              'وصل إلى المستوى 5.',                              '📈', 'level',               5,     60, true),
  ('level_10',        'متمرّس',            'وصل إلى المستوى 10.',                             '🔥', 'level',               10,    70, true),
  ('level_25',        'محترف',             'وصل إلى المستوى 25.',                             '🏆', 'level',               25,    80, true),
  ('level_50',        'أسطورة Wattar',     'وصل إلى المستوى 50.',                             '🐉', 'level',               50,    90, true),
  ('xp_1000',         'جامع الخبرة',       'اجمع 1,000 XP.',                                  '✨', 'xp',                  1000,  100, true),
  ('xp_10000',        'خبير',              'اجمع 10,000 XP.',                                 '💎', 'xp',                  10000, 110, true),
  ('story_first',     'أول قصة',           'انشر أول قصة.',                                   '📸', 'stories',             1,     120, true),
  ('story_10',        'راوي القصص',        'انشر 10 قصص.',                                    '🎬', 'stories',             10,    130, true),
  ('host_first_room', 'صاحب مساحة',        'أنشئ أول غرفة صوتية.',                            '🎙️', 'rooms_hosted',        1,     140, true),
  ('host_5_rooms',    'منظّم فعاليات',     'أنشئ 5 غرف صوتية.',                               '🎪', 'rooms_hosted',        5,     150, true),
  ('followers_100',   'شخصية مؤثرة',       'احصل على 100 متابع.',                             '📣', 'followers',           100,   160, true),
  ('followers_1000',  'أيقونة',            'احصل على 1,000 متابع.',                           '🌍', 'followers',           1000,  170, true),
  ('vip_member',      'عضو VIP',           'اشترك في عضوية VIP.',                             '👑', 'vip_member',          1,     180, true),
  ('loyalty_7',       'وفيّ',              'سلسلة ولاء 7 أيام متصلة.',                        '❤️', 'loyalty_best_streak', 7,     190, true),
  ('loyalty_30',      'مخلص',              'سلسلة ولاء 30 يوماً متصلة.',                      '💠', 'loyalty_best_streak', 30,    200, true),
  ('bag_5',           'جامع الهدايا',      'امتلك 5 هدايا رمزية في حقيبتك.',                  '🎒', 'bag_gifts',           5,     210, true)
ON CONFLICT (key) DO UPDATE
  SET title = EXCLUDED.title,
      description = EXCLUDED.description,
      emoji = EXCLUDED.emoji,
      metric = EXCLUDED.metric,
      target = EXCLUDED.target,
      sort_order = EXCLUDED.sort_order,
      is_active = EXCLUDED.is_active,
      updated_at = now();

COMMIT;
