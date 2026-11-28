-- ============================================================
-- patch_m10_gift_catalog_dedupe.sql
-- M10.1: تنظيف تكرار كتالوج الهدايا.
-- سبب: patch_m10_gift_catalog_expand.sql أعاد إدراج «وردة» (100) و«قلب» (500)
--       بدون ON CONFLICT فظهرت نسختان في متجر الهدايا.
-- الحل: أرشفة النسخ الأحدث (is_active=false + archived_at) والإبقاء على الأقدم،
--       فلا تُحذف سجلات ولا تنكسر مراجع gift_transactions / user_gift_bag.
-- ============================================================
BEGIN;

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY lower(btrim(coalesce(nullif(btrim(name_ar), ''), name))), price_gold
           ORDER BY created_at, id
         ) AS rn
  FROM public.gifts
  WHERE is_active
    AND NOT is_symbolic
    AND archived_at IS NULL
)
UPDATE public.gifts g
SET is_active = false,
    archived_at = now(),
    updated_at = now()
FROM ranked r
WHERE g.id = r.id
  AND r.rn > 1;

COMMIT;
