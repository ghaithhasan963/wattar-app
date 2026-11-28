-- ============================================================================
-- patch_m10_soulmate_simple.sql — Soulmate البسيط (اقتراحات توافق خفيفة)
-- النطاق: خلف Feature Flag feature_soulmate_simple، بدون AI مدفوع.
-- إشارات v1: تفاعل هدايا حديث (آخر 30 يومًا) + استبعاد الحظر/النفس/المعطّلين.
-- ============================================================================
BEGIN;

-- جلسة service_role لتجاوز زناد التدقيق على admin_settings (نمط patches موجودة)
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- تأكد من وجود Feature Flag (مُضاف مسبقًا في patch_m10_random_voice_1v1، هذا احتياط)
INSERT INTO public.admin_settings (key, value, description, is_public)
VALUES ('feature_soulmate_simple', 'false'::jsonb, 'تفعيل اقتراحات توأم الروح البسيطة داخل التطبيق', true)
ON CONFLICT (key) DO NOTHING;

-- خصوصية/إلغاء اشتراك بسيط
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS soulmate_opt_out boolean NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------------
-- RPC: ضبط إلغاء الاشتراك
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_soulmate_opt_out(p_opt_out boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول أولاً';
  END IF;
  UPDATE public.users
  SET soulmate_opt_out = COALESCE(p_opt_out, false), updated_at = now()
  WHERE id = v_uid;
  RETURN jsonb_build_object('ok', true, 'soulmate_opt_out', COALESCE(p_opt_out, false));
END;
$$;
REVOKE ALL ON FUNCTION public.set_soulmate_opt_out(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_soulmate_opt_out(boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- RPC: اقتراحات Soulmate بسيطة
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_soulmate_suggestions(p_limit integer DEFAULT 10)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_enabled boolean := false;
  v_opt_out boolean := false;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 10), 1), 20);
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول أولاً';
  END IF;

  SELECT public.feature_flag_enabled('feature_soulmate_simple') INTO v_enabled;
  IF NOT v_enabled THEN
    RETURN jsonb_build_object('enabled', false, 'items', '[]'::jsonb);
  END IF;

  SELECT u.soulmate_opt_out INTO v_opt_out FROM public.users u WHERE u.id = v_uid;
  IF COALESCE(v_opt_out, false) THEN
    RETURN jsonb_build_object('enabled', true, 'opted_out', true, 'items', '[]'::jsonb);
  END IF;

  WITH recent_gifts AS (
    SELECT
      CASE WHEN gt.from_user_id = v_uid THEN gt.to_user_id ELSE gt.from_user_id END AS other_id,
      COUNT(*) FILTER (WHERE gt.from_user_id = v_uid) AS sent_count,
      COUNT(*) FILTER (WHERE gt.to_user_id = v_uid) AS received_count,
      MAX(gt.created_at) AS last_interaction_at
    FROM public.gift_transactions gt
    WHERE (gt.from_user_id = v_uid OR gt.to_user_id = v_uid)
      AND gt.created_at >= now() - interval '30 days'
    GROUP BY 1
  ),
  scored AS (
    SELECT
      rg.other_id,
      rg.sent_count,
      rg.received_count,
      rg.last_interaction_at,
      (CASE WHEN rg.sent_count > 0 AND rg.received_count > 0 THEN 40 ELSE 0 END
       + LEAST(rg.sent_count, 5) * 4
       + LEAST(rg.received_count, 5) * 4
       + CASE WHEN rg.last_interaction_at >= now() - interval '7 days' THEN 10 ELSE 0 END
      )::int AS score,
      CASE
        WHEN rg.sent_count > 0 AND rg.received_count > 0 THEN 'تبادلتم الهدايا مؤخرًا'
        WHEN rg.sent_count > 0 THEN 'أرسلت له هدايا مؤخرًا'
        ELSE 'أرسل لك هدايا مؤخرًا'
      END AS reason
    FROM recent_gifts rg
    WHERE rg.other_id IS NOT NULL
      AND rg.other_id <> v_uid
  )
  SELECT COALESCE(jsonb_agg(row_to_json(x)::jsonb), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      u.id AS user_id,
      u.username,
      u.display_name,
      u.avatar_url,
      u.level,
      s.score,
      s.reason,
      s.last_interaction_at
    FROM scored s
    JOIN public.users u ON u.id = s.other_id
    WHERE u.status = 'active'
      AND COALESCE(u.soulmate_opt_out, false) = false
      AND NOT EXISTS (
        SELECT 1 FROM public.user_blocks b
        WHERE (b.blocker_id = v_uid AND b.blocked_id = u.id)
           OR (b.blocker_id = u.id AND b.blocked_id = v_uid)
      )
    ORDER BY s.score DESC, s.last_interaction_at DESC NULLS LAST
    LIMIT v_limit
  ) x;

  RETURN jsonb_build_object(
    'enabled', true,
    'opted_out', false,
    'items', v_rows
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_soulmate_suggestions(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_soulmate_suggestions(integer) TO authenticated;

COMMIT;
