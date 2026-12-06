-- ============================================================================
-- Wattar — رقعة متجر المميزات (إطارات/تأثيرات دخول/فقاعات/صلاحيات/شكلية)
-- تعمل بعد wattar_schema.sql (تحتاج record_wallet_transaction وجدول users).
-- مهم: الملف بلا BEGIN/COMMIT لأن ALTER TYPE ... ADD VALUE لا يجري داخل معاملة
-- تستخدم القيمة الجديدة في نفس الوقت (قيد PostgreSQL).
-- ============================================================================

-- 1) قيمة حركة جديدة في دفتر المحفظة
ALTER TYPE public.wallet_tx_type ADD VALUE IF NOT EXISTS 'store_purchase';

-- 2) كتالوج المميزات (مطابق لكتالوج العميل src/lib/storeFeatures.ts)
CREATE TABLE IF NOT EXISTS public.store_features (
  feature_key   TEXT PRIMARY KEY CHECK (length(feature_key) BETWEEN 3 AND 60),
  category      TEXT NOT NULL CHECK (category IN ('frames', 'entry', 'bubbles', 'privileges', 'cosmetics')),
  name_ar       TEXT NOT NULL CHECK (length(trim(name_ar)) BETWEEN 2 AND 60),
  description_ar TEXT NOT NULL CHECK (length(trim(description_ar)) BETWEEN 5 AND 160),
  emoji         TEXT NOT NULL DEFAULT '✨',
  price         BIGINT NOT NULL CHECK (price > 0),
  rarity        TEXT NOT NULL CHECK (rarity IN ('common', 'uncommon', 'rare', 'epic', 'legendary')),
  sort_order    INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  is_available  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_store_features_available
  ON public.store_features (category, sort_order) WHERE is_available;

ALTER TABLE public.store_features ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_features FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.store_features TO authenticated;

-- 3) جرد المستخدم من المميزات
CREATE TABLE IF NOT EXISTS public.user_features (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  feature_key  TEXT NOT NULL REFERENCES public.store_features(feature_key) ON DELETE CASCADE,
  equipped     BOOLEAN NOT NULL DEFAULT FALSE,
  acquired_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_features_unique UNIQUE (user_id, feature_key)
);
CREATE INDEX IF NOT EXISTS idx_user_features_user
  ON public.user_features (user_id) WHERE equipped;

ALTER TABLE public.user_features ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_features FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_features TO authenticated;

DROP POLICY IF EXISTS wattar_user_features_owner_read ON public.user_features;
CREATE POLICY wattar_user_features_owner_read
  ON public.user_features FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- 4) قراءة الكتالوج (عام لأي مستخدم مسجل)
CREATE OR REPLACE FUNCTION public.list_store_features()
RETURNS SETOF public.store_features
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT * FROM public.store_features
  WHERE is_available
  ORDER BY category, sort_order;
$$;
REVOKE ALL ON FUNCTION public.list_store_features() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_store_features() TO authenticated;

-- 5) جرد المستخدم الحالي
CREATE OR REPLACE FUNCTION public.list_my_features()
RETURNS TABLE (feature_key TEXT, equipped BOOLEAN, acquired_at TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT uf.feature_key, uf.equipped, uf.acquired_at
  FROM public.user_features uf
  WHERE uf.user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.list_my_features() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_my_features() TO authenticated;

-- 6) الشراء: قفل صف المستخدم، خصم ذرّي عبر دفتر المحفظة، إضافة للجرد
CREATE OR REPLACE FUNCTION public.purchase_wattar_feature(p_feature_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id     UUID := auth.uid();
  v_feature     public.store_features%ROWTYPE;
  v_new_balance BIGINT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  SELECT * INTO v_feature FROM public.store_features
  WHERE feature_key = p_feature_key AND is_available
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'feature_unavailable';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_features
    WHERE user_id = v_user_id AND feature_key = p_feature_key
  ) THEN
    RAISE EXCEPTION 'already_owned';
  END IF;

  PERFORM public.record_wallet_transaction(
    p_user_id         => v_user_id,
    p_type            => 'store_purchase',
    p_amount          => -v_feature.price,
    p_currency        => 'gold',
    p_reference_type  => 'store_feature',
    p_metadata        => jsonb_build_object('feature_key', p_feature_key),
    p_function_name   => 'purchase_wattar_feature'
  );

  SELECT balance_gold INTO v_new_balance FROM public.users WHERE id = v_user_id;

  -- فئات المقعد الواحد: إلغاء تفعيل أخريات الفئة قبل إضافة الجديدة مفعّلة
  IF v_feature.category IN ('frames', 'entry', 'bubbles') THEN
    UPDATE public.user_features uf
    SET equipped = FALSE
    FROM public.store_features f
    WHERE uf.feature_key = f.feature_key
      AND uf.user_id = v_user_id
      AND f.category = v_feature.category;
  END IF;

  INSERT INTO public.user_features (user_id, feature_key, equipped)
  VALUES (v_user_id, p_feature_key, TRUE);

  RETURN jsonb_build_object(
    'feature_key', p_feature_key,
    'equipped', TRUE,
    'new_balance', v_new_balance
  );
END;
$$;
REVOKE ALL ON FUNCTION public.purchase_wattar_feature(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purchase_wattar_feature(TEXT) TO authenticated;

-- 7) التفعيل/إلغاء التفعيل
--    فئات المقعد الواحد (frames/entry/bubbles): تفعيل واحدة يلغي أخريات فئتها.
--    الفئات المتعددة (privileges/cosmetics): تُفعّل كل واحدة على حدة.
CREATE OR REPLACE FUNCTION public.equip_wattar_feature(p_feature_key TEXT, p_equipped BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id  UUID := auth.uid();
  v_category TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  IF p_equipped THEN
    SELECT f.category INTO v_category
    FROM public.user_features uf
    JOIN public.store_features f ON f.feature_key = uf.feature_key
    WHERE uf.user_id = v_user_id AND uf.feature_key = p_feature_key
    FOR UPDATE OF uf;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'not_owned';
    END IF;

    IF v_category IN ('frames', 'entry', 'bubbles') THEN
      UPDATE public.user_features uf
      SET equipped = FALSE
      FROM public.store_features f
      WHERE uf.feature_key = f.feature_key
        AND uf.user_id = v_user_id
        AND f.category = v_category
        AND uf.feature_key <> p_feature_key;
    END IF;
  END IF;

  UPDATE public.user_features
  SET equipped = p_equipped
  WHERE user_id = v_user_id AND feature_key = p_feature_key;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_owned';
  END IF;

  RETURN jsonb_build_object('feature_key', p_feature_key, 'equipped', p_equipped);
END;
$$;
REVOKE ALL ON FUNCTION public.equip_wattar_feature(TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.equip_wattar_feature(TEXT, BOOLEAN) TO authenticated;

-- 7-ب) الإطار المفعّل لملف عام (يظهر لزوار الملف)
CREATE OR REPLACE FUNCTION public.get_wattar_equipped_frame(p_user_id UUID)
RETURNS TABLE (feature_key TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT uf.feature_key
  FROM public.user_features uf
  JOIN public.store_features f ON f.feature_key = uf.feature_key
  WHERE uf.user_id = p_user_id
    AND uf.equipped
    AND f.category = 'frames'
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_wattar_equipped_frame(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_wattar_equipped_frame(UUID) TO authenticated;

-- 7-ج) الصلاحيات المفعّلة لمجموعة مستخدمين (شارات المقاعد في الغرف — دفعة واحدة)
CREATE OR REPLACE FUNCTION public.get_wattar_user_privileges(p_user_ids UUID[])
RETURNS TABLE (user_id UUID, feature_key TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT uf.user_id, uf.feature_key
  FROM public.user_features uf
  JOIN public.store_features f ON f.feature_key = uf.feature_key
  WHERE uf.equipped
    AND f.category = 'privileges'
    AND uf.user_id = ANY (p_user_ids);
$$;
REVOKE ALL ON FUNCTION public.get_wattar_user_privileges(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_wattar_user_privileges(UUID[]) TO authenticated;

-- 8) البيانات: 52 ميزة (12 إطار + 10 دخول + 8 فقاعات + 12 صلاحية + 10 شكلية)
INSERT INTO public.store_features
  (feature_key, category, name_ar, description_ar, emoji, price, rarity, sort_order)
VALUES
  ('frame_steel', 'frames', 'إطار الصلب', 'إطار معدني متين حول صورتك', '🛡️', 600, 'common', 1),
  ('frame_silver', 'frames', 'إطار الفضة', 'لمعة فضية هادئة حول صورتك', '🥈', 1200, 'uncommon', 2),
  ('frame_rose', 'frames', 'إطار الورد', 'حلقة وردية دافئة تلتف حول أفاتارك', '🌹', 1800, 'uncommon', 3),
  ('frame_emerald', 'frames', 'إطار الزمرد', 'أخضر زمردي يلمع من بعيد', '💚', 2500, 'uncommon', 4),
  ('frame_neon', 'frames', 'إطار النيون', 'توهج نيون حاد يلفت الأنظار', '⚡', 3500, 'rare', 5),
  ('frame_flame', 'frames', 'إطار اللهب', 'شعلة دائمة تحيط بصورتك', '🔥', 5000, 'rare', 6),
  ('frame_ice', 'frames', 'إطار الجليد', 'بلورات ثلجية باردة حول أفاتارك', '❄️', 5000, 'rare', 7),
  ('frame_rainbow', 'frames', 'قوس قزح', 'سبعة ألوان تدور حول صورتك', '🌈', 8000, 'rare', 8),
  ('frame_royal', 'frames', 'الإطار الملكي', 'ذهب ملكي بزخرفة نبيلة', '👑', 12000, 'epic', 9),
  ('frame_diamond', 'frames', 'إطار الماس', 'بريق ماسي يقطّر حول صورتك', '💎', 16000, 'epic', 10),
  ('frame_galaxy', 'frames', 'إطار المجرّة', 'نجوم وسدائم تدور حول أفاتارك', '🌌', 22000, 'legendary', 11),
  ('frame_angel', 'frames', 'هالة الملاك', 'هالة ضوئية طاهرة فوق صورتك', '😇', 30000, 'legendary', 12),
  ('entry_spark', 'entry', 'دخول البريق', 'بريق نجمي يرافق دخولك للغرفة', '✨', 1500, 'uncommon', 1),
  ('entry_petals', 'entry', 'دخول الورود', 'بتلات ورد تتناثر عند دخولك', '🌸', 2500, 'uncommon', 2),
  ('entry_snow', 'entry', 'دخول الثلج', 'ندف ثلج تسبق خطوتك', '☃️', 3500, 'rare', 3),
  ('entry_fire', 'entry', 'دخول النار', 'لهيب يعلن وصولك بصوت عالٍ', '🔥', 5000, 'rare', 4),
  ('entry_bolt', 'entry', 'دخول الصاعقة', 'برق يضرب مكان دخولك', '⚡', 6000, 'rare', 5),
  ('entry_butterfly', 'entry', 'فراشات الدخول', 'فراشات ملونة تحوم حولك', '🦋', 7500, 'rare', 6),
  ('entry_crown', 'entry', 'دخول التاج', 'تاج متساقط يهبط فوق رأسك', '👑', 12000, 'epic', 7),
  ('entry_wolf', 'entry', 'روح الذئب', 'ذئب ضوئي يعوي ويصطف بجانبك', '🐺', 15000, 'epic', 8),
  ('entry_dragon', 'entry', 'نفَس التنين', 'تنين يطير ويثير الغبار عند دخولك', '🐉', 22000, 'legendary', 9),
  ('entry_phoenix', 'entry', 'دخول العنقاء', 'طائر النار يولد من رمادك كل مرة', '🦅', 28000, 'legendary', 10),
  ('bubble_teal', 'bubbles', 'فقاعة الفيروز', 'لون فيروزي مميز لفقاعات رسائلك', '💬', 900, 'common', 1),
  ('bubble_rose', 'bubbles', 'فقاعة الورد', 'وردي دافئ لرسائلك الخاصة', '🌷', 1200, 'uncommon', 2),
  ('bubble_violet', 'bubbles', 'فقاعة البنفسج', 'بنفسج ملكي يغلف كلامك', '💜', 1500, 'uncommon', 3),
  ('bubble_ocean', 'bubbles', 'فقاعة المحيط', 'أزرق محيطي عميق لرسائلك', '🌊', 2200, 'uncommon', 4),
  ('bubble_sunset', 'bubbles', 'فقاعة الغروب', 'تدرج غروب برتقالي ساحر', '🌅', 3000, 'rare', 5),
  ('bubble_emerald', 'bubbles', 'فقاعة الزمرد', 'أخضر زمردي فاخر لكلامك', '🟢', 3500, 'rare', 6),
  ('bubble_gold', 'bubbles', 'فقاعة الذهب', 'ذهب خالص لكل رسالة ترسلها', '💛', 6000, 'rare', 7),
  ('bubble_midnight', 'bubbles', 'فقاعة منتصف الليل', 'ليل نجمي داكن بحدود مضيئة', '🌙', 9000, 'epic', 8),
  ('priv_priority_mic', 'privileges', 'أولوية المايك', 'تقدَم في طابور طلب المايك دائماً', '🎙️', 4000, 'uncommon', 1),
  ('priv_unlimited_dms', 'privileges', 'رسائل بلا حدود', 'راسل من تشاء دون قيود يومية', '✉️', 5000, 'uncommon', 2),
  ('priv_name_glow', 'privileges', 'توهج الاسم', 'اسمك يلمع بلون مميز في الغرف', '🌟', 6000, 'uncommon', 3),
  ('priv_seat_lock', 'privileges', 'قفل المقعد', 'مقعدك محفوظ ولا يُزاحم أثناء غيابك', '🔒', 8000, 'rare', 4),
  ('priv_vip_queue', 'privileges', 'طابور VIP', 'أولوية مطلقة في كل قوائم الانتظار', '⏩', 9000, 'rare', 5),
  ('priv_free_join', 'privileges', 'الصعود بلا إذن', 'ادخل غرف الطلبات مباشرة دون انتظار موافقة المضيف', '🚪', 12000, 'epic', 6),
  ('priv_room_link', 'privileges', 'رابط غرفة خاص', 'رابط دائم خاص بك تدعو منه أصدقاءك', '🔗', 14000, 'epic', 7),
  ('priv_anti_mute', 'privileges', 'مانع الكتم', 'لا يمكن كتمك في أي غرفة دردشة', '🤐', 15000, 'epic', 8),
  ('priv_anti_kick', 'privileges', 'درع الطرد', 'حماية من تصويت الطرد في الغرف', '🛡️', 18000, 'epic', 9),
  ('priv_invisible_join', 'privileges', 'الدخول الخفي', 'ادخل أي غرفة دون إظهار تنبيه الدخول', '👻', 24000, 'legendary', 10),
  ('priv_full_room', 'privileges', 'دخول الممتلئة', 'مقعد إضافي لك حتى في الغرف الممتلئة', '🎟️', 26000, 'legendary', 11),
  ('priv_founder', 'privileges', 'لقب المؤسس', 'لقب دائم ذهبي بجانب اسمك في كل مكان', '🏅', 50000, 'legendary', 12),
  ('cos_name_color', 'cosmetics', 'لون الاسم', 'اختر لوناً خاصاً يظهر لاسمك في الملف', '🎨', 2000, 'uncommon', 1),
  ('cos_voice_waves', 'cosmetics', 'موجات صوتية', 'موجات صوت متحركة عند كلامك', '💠', 2800, 'uncommon', 2),
  ('cos_typing_glow', 'cosmetics', 'كتابة متلألئة', 'مؤشر كتابة متوهج يلفت الأنظار', '⌨️', 3200, 'rare', 3),
  ('cos_mood_ring', 'cosmetics', 'خاتم المزاج', 'حلقة مزاج تتغير لونها مع حالتك', '💍', 3600, 'rare', 4),
  ('cos_avatar_pose', 'cosmetics', 'وضعية متحركة', 'أفاتارك يتحرك بحركة لطيفة دائمة', '🕺', 5500, 'rare', 5),
  ('cos_profile_theme', 'cosmetics', 'ثيم الملف', 'ثيم لوني خاص يغلف ملفك الشخصي', '🖼️', 7000, 'rare', 6),
  ('cos_level_shield', 'cosmetics', 'درع المستوى', 'يحمي مستواك من التراجع عند الغياب', '⚜️', 8500, 'epic', 7),
  ('cos_follow_effect', 'cosmetics', 'تأثير المتابعة', 'احتفال لطيف عندما يتابعك أحدهم', '💫', 10000, 'epic', 8),
  ('cos_birthday', 'cosmetics', 'حزمة عيد الميلاد', 'احتفال سنوي كامل في يوم ميلادك', '🎂', 12000, 'epic', 9),
  ('cos_anniversary', 'cosmetics', 'وسام الذكرى', 'وسام سنوي يزداد توهجاً مع بقائك', '🎖️', 20000, 'legendary', 10)
ON CONFLICT (feature_key) DO UPDATE
  SET category = EXCLUDED.category,
      name_ar = EXCLUDED.name_ar,
      description_ar = EXCLUDED.description_ar,
      emoji = EXCLUDED.emoji,
      price = EXCLUDED.price,
      rarity = EXCLUDED.rarity,
      sort_order = EXCLUDED.sort_order;
