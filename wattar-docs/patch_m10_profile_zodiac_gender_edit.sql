-- M10.1: تعديل الملف بعد التسجيل — دعم تعديل الجنس وإضافة البرج (اختياري)
-- يُطبَّق على remoto بعد تأكيد صريح ضمن التفويض القائم.

BEGIN;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS zodiac_sign text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_zodiac_sign_valid'
      AND conrelid = 'public.users'::regclass
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_zodiac_sign_valid
      CHECK (
        zodiac_sign IS NULL OR zodiac_sign IN (
          'aries','taurus','gemini','cancer','leo','virgo',
          'libra','scorpio','sagittarius','capricorn','aquarius','pisces'
        )
      );
  END IF;
END $$;

-- توسيع RPC تعديل الملف ليقبل الجنس والبرج (مع افتراضات للتوافق الخلفي)
CREATE OR REPLACE FUNCTION public.update_my_profile(
  p_username text,
  p_display_name text,
  p_bio text,
  p_avatar_url text,
  p_gender text DEFAULT NULL,
  p_zodiac_sign text DEFAULT NULL
)
RETURNS SETOF public.users
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_username text := lower(trim(coalesce(p_username, '')));
  v_display_name text := nullif(trim(coalesce(p_display_name, '')), '');
  v_bio text := nullif(trim(coalesce(p_bio, '')), '');
  v_gender text := nullif(lower(trim(coalesce(p_gender, ''))), '');
  v_zodiac text := nullif(lower(trim(coalesce(p_zodiac_sign, ''))), '');
  v_profile public.users%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول لتعديل الملف الشخصي';
  END IF;

  IF v_username !~ '^[a-z0-9_]{3,30}$' THEN
    RAISE EXCEPTION 'اسم المستخدم يجب أن يتكون من 3 إلى 30 حرفًا أو رقمًا أو شرطة سفلية';
  END IF;
  IF length(v_display_name) > 80 THEN
    RAISE EXCEPTION 'الاسم الظاهر لا يمكن أن يتجاوز 80 حرفًا';
  END IF;
  IF length(v_bio) > 160 THEN
    RAISE EXCEPTION 'النبذة لا يمكن أن تتجاوز 160 حرفًا';
  END IF;
  IF p_avatar_url IS NOT NULL
     AND p_avatar_url !~ ('/storage/v1/object/public/avatars/' || v_user_id::text || '/[^/]+$') THEN
    RAISE EXCEPTION 'رابط الصورة غير صالح';
  END IF;
  IF v_gender IS NOT NULL AND v_gender NOT IN ('female','male','other') THEN
    RAISE EXCEPTION 'قيمة الجنس غير صالحة';
  END IF;
  IF v_zodiac IS NOT NULL AND v_zodiac NOT IN (
    'aries','taurus','gemini','cancer','leo','virgo',
    'libra','scorpio','sagittarius','capricorn','aquarius','pisces'
  ) THEN
    RAISE EXCEPTION 'قيمة البرج غير صالحة';
  END IF;

  UPDATE public.users
  SET username = v_username,
      display_name = v_display_name,
      bio = v_bio,
      avatar_url = p_avatar_url,
      gender = COALESCE(v_gender, gender),
      zodiac_sign = CASE WHEN p_zodiac_sign IS NULL THEN zodiac_sign ELSE v_zodiac END
  WHERE id = v_user_id
  RETURNING * INTO v_profile;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'تعذر العثور على ملف المستخدم';
  END IF;

  RETURN NEXT v_profile;
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_profile(text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_my_profile(text, text, text, text, text, text) TO authenticated;

COMMIT;