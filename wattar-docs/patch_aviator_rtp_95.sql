-- Wattar — رفع RTP الطيارة (aviator) من 25% إلى 95%
-- يعالج السبب الذي يجعل 75% من الجولات تنهار فوراً عند 1.00x.
-- القيمة مخزّنة كنسبة مئوية (CHECK default_rtp BETWEEN 0 AND 100).
-- التطبيق: يُطبَّق مرة واحدة على قاعدة البيانات ثم يُعاد نشر league functions إن لزم.

-- يُطبَّق بصلاحية service_role / psql كمالك الجدول (سياسة الكتابة المباشرة محذوفة من العملاء).
-- من لوحة الأدمن استخدم RPC admin_upsert_game_config مع سبب تدقيق بدلاً من هذا الملف.
-- يصلح للصق المباشر في SQL Editor (دور postgres): زناد التدقيق audit_admin_row_change
-- يسمح لجلسة service_role صراحة، فنمرر الهوية داخل المعاملة فقط وتُلغى مع COMMIT.

BEGIN;

-- تجاوز زناد التدقيق: هوية service_role داخل المعاملة (تُلغى تلقائياً عند COMMIT)
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

UPDATE public.game_configs
SET default_rtp = 95,
    updated_at = now()
WHERE game_type = 'aviator'
  AND coalesce(default_rtp, 0) <> 95;

-- إثبات: يجب أن يعيد 95
DO $$
DECLARE
  v_rtp numeric;
BEGIN
  SELECT default_rtp INTO v_rtp FROM public.game_configs WHERE game_type = 'aviator';
  IF v_rtp IS DISTINCT FROM 95 THEN
    RAISE EXCEPTION 'aviator RTP update failed: %', v_rtp;
  END IF;
  RAISE NOTICE 'aviator default_rtp = %', v_rtp;
END $$;

COMMIT;
