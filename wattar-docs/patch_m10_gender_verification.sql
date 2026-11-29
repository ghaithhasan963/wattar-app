-- M10.1: توثيق الجنس (مجاني، مراجعة يدوية من الأدمن)
-- الهدف: منع انتحال الجنس (مثلاً تسجيل شاب كفتاة) عبر سيلفي كاميرا فقط + تحدٍ عشوائي.
-- يُطبَّق على remoto بعد تأكيد صريح.

BEGIN;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS gender_verified_at timestamptz;

CREATE TABLE IF NOT EXISTS public.gender_verification_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  claimed_gender text NOT NULL CHECK (claimed_gender IN ('female', 'male', 'other')),
  challenge_code text NOT NULL,
  challenge_prompt_ar text NOT NULL,
  image_path text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note text,
  reviewed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gender_verification_requests_user_created
  ON public.gender_verification_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gender_verification_requests_status_created
  ON public.gender_verification_requests(status, created_at DESC);

ALTER TABLE public.gender_verification_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS gvr_select_own ON public.gender_verification_requests;
CREATE POLICY gvr_select_own ON public.gender_verification_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- لا INSERT/UPDATE مباشر من العميل؛ يتم عبر RPCs SECURITY DEFINER.

-- Storage bucket خاص لسيلفي التوثيق (كاميرا فقط يُفرض من العميل)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('gender-verification', 'gender-verification', false, 6291456, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS gvr_storage_owner_insert ON storage.objects;
CREATE POLICY gvr_storage_owner_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'gender-verification'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS gvr_storage_owner_select ON storage.objects;
CREATE POLICY gvr_storage_owner_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'gender-verification'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS gvr_storage_admin_select ON storage.objects;
CREATE POLICY gvr_storage_admin_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'gender-verification'
    AND public.admin_staff_can(auth.uid(), 'users.view')
  );

-- RPC: المستخدم ينشئ طلب توثيق بعد رفع الصورة من الكاميرا
CREATE OR REPLACE FUNCTION public.submit_gender_verification(
  p_claimed_gender text,
  p_challenge_code text,
  p_challenge_prompt_ar text,
  p_image_path text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_user public.users%ROWTYPE;
  v_pending uuid;
  v_id uuid;
  v_gender text := nullif(lower(trim(coalesce(p_claimed_gender, ''))), '');
  v_code text := nullif(trim(coalesce(p_challenge_code, '')), '');
  v_prompt text := nullif(trim(coalesce(p_challenge_prompt_ar, '')), '');
  v_path text := nullif(trim(coalesce(p_image_path, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول';
  END IF;
  SELECT * INTO v_user FROM public.users WHERE id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'المستخدم غير موجود';
  END IF;
  IF v_gender IS NULL OR v_gender NOT IN ('female','male','other') THEN
    RAISE EXCEPTION 'الجنس غير صالح';
  END IF;
  IF v_user.gender IS DISTINCT FROM v_gender THEN
    RAISE EXCEPTION 'يجب أن يطابق التوثيق جنس حسابك الحالي';
  END IF;
  IF v_code IS NULL OR length(v_code) > 32 THEN
    RAISE EXCEPTION 'رمز التحدي غير صالح';
  END IF;
  IF v_prompt IS NULL OR length(v_prompt) > 200 THEN
    RAISE EXCEPTION 'نص التحدي غير صالح';
  END IF;
  IF v_path IS NULL OR v_path !~ ('^' || v_uid::text || '/[^/]+\.(jpg|jpeg|png|webp)$') THEN
    RAISE EXCEPTION 'مسار الصورة غير صالح';
  END IF;

  SELECT id INTO v_pending
  FROM public.gender_verification_requests
  WHERE user_id = v_uid AND status = 'pending'
  ORDER BY created_at DESC
  LIMIT 1;
  IF v_pending IS NOT NULL THEN
    RAISE EXCEPTION 'لديك طلب توثيق قيد المراجعة';
  END IF;

  INSERT INTO public.gender_verification_requests (
    user_id, claimed_gender, challenge_code, challenge_prompt_ar, image_path, status
  ) VALUES (
    v_uid, v_gender, v_code, v_prompt, v_path, 'pending'
  ) RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'request_id', v_id, 'status', 'pending');
END;
$$;

REVOKE ALL ON FUNCTION public.submit_gender_verification(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_gender_verification(text, text, text, text) TO authenticated;

-- RPC: المستخدم يقرأ آخر طلب له
CREATE OR REPLACE FUNCTION public.get_my_gender_verification()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.gender_verification_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول';
  END IF;
  SELECT * INTO v_row
  FROM public.gender_verification_requests
  WHERE user_id = v_uid
  ORDER BY created_at DESC
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'none');
  END IF;
  RETURN jsonb_build_object(
    'id', v_row.id,
    'status', v_row.status,
    'claimed_gender', v_row.claimed_gender,
    'challenge_code', v_row.challenge_code,
    'challenge_prompt_ar', v_row.challenge_prompt_ar,
    'image_path', v_row.image_path,
    'review_note', v_row.review_note,
    'created_at', v_row.created_at,
    'reviewed_at', v_row.reviewed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_gender_verification() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_gender_verification() TO authenticated;

-- RPC: الأدمن يعرض الطلبات
CREATE OR REPLACE FUNCTION public.admin_list_gender_verifications(
  p_admin_id uuid,
  p_status text DEFAULT 'pending',
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status text := nullif(lower(trim(coalesce(p_status, ''))), '');
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_admin_id
       OR NOT public.admin_staff_can(p_admin_id, 'users.view') THEN
      RAISE EXCEPTION 'غير مصرح بعرض طلبات توثيق الجنس';
    END IF;
  END IF;
  IF v_status IS NOT NULL AND v_status NOT IN ('pending','approved','rejected','all') THEN
    RAISE EXCEPTION 'حالة غير صالحة';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(t)::jsonb ORDER BY t.created_at DESC)
    FROM (
      SELECT
        r.id, r.user_id, r.claimed_gender, r.challenge_code, r.challenge_prompt_ar,
        r.image_path, r.status, r.review_note, r.reviewed_by, r.reviewed_at, r.created_at,
        u.username, u.display_name, u.avatar_url, u.gender AS current_gender, u.gender_verified_at
      FROM public.gender_verification_requests r
      JOIN public.users u ON u.id = r.user_id
      WHERE (v_status IS NULL OR v_status = 'all' OR r.status = v_status)
      ORDER BY r.created_at DESC
      LIMIT v_limit
    ) t
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_gender_verifications(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_gender_verifications(uuid, text, integer) TO authenticated, service_role;

-- RPC: الأدمن يراجع الطلب
CREATE OR REPLACE FUNCTION public.admin_review_gender_verification(
  p_admin_id uuid,
  p_request_id uuid,
  p_status text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req public.gender_verification_requests%ROWTYPE;
  v_status text := nullif(lower(trim(coalesce(p_status, ''))), '');
  v_note text := nullif(trim(coalesce(p_note, '')), '');
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_admin_id
       OR NOT public.admin_staff_can(p_admin_id, 'users.manage') THEN
      RAISE EXCEPTION 'غير مصرح بمراجعة طلبات توثيق الجنس';
    END IF;
  END IF;
  IF v_status NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION 'حالة المراجعة غير صالحة';
  END IF;
  IF v_status = 'rejected' AND v_note IS NULL THEN
    RAISE EXCEPTION 'سبب الرفض مطلوب';
  END IF;

  SELECT * INTO v_req
  FROM public.gender_verification_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الطلب غير موجود';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'تمت مراجعة هذا الطلب مسبقًا';
  END IF;

  UPDATE public.gender_verification_requests
  SET status = v_status,
      review_note = v_note,
      reviewed_by = p_admin_id,
      reviewed_at = now(),
      updated_at = now()
  WHERE id = p_request_id;

  IF v_status = 'approved' THEN
    UPDATE public.users
    SET gender_verified_at = now()
    WHERE id = v_req.user_id
      AND gender = v_req.claimed_gender;
  END IF;

  RETURN jsonb_build_object('ok', true, 'request_id', p_request_id, 'status', v_status);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_gender_verification(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_gender_verification(uuid, uuid, text, text) TO authenticated, service_role;

COMMIT;