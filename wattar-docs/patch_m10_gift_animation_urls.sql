-- M10.1: تعبئة روابط أصول الهدايا 3D المُصيّرة مسبقًا (animation_url)
-- الحالة: TEMPLATE — لا يُطبَّق كما هو. املأ الروابط بعد رفع الأصول ثم طبّق عبر Supabase SQL Editor/CLI.
--
-- الخطوات:
-- 1) أنتج الأصول حسب wattar-docs/M10_GIFT_3D_ASSET_CONTRACT.md
-- 2) ارفعها إلى Supabase Storage (bucket عام مثل gifts-3d) أو CDN
-- 3) استبدل <PUBLIC_URL> بالروابط العامة النهائية
-- 4) راجع الأسماء/المعرّفات لتطابق كتالوج public.gifts الحالي (16 هدية حالياً)
-- 5) طبّق على remoto بعد تأكيد صريح، ثم حدّث MIGRATIONS_REGISTRY.md
--
-- ملاحظة: التحديث بالاسم (name) لأن الكتالوج الحالي معرّف بالأسماء الإنجليزية في patch_m10_gift_catalog_expand.sql.
-- إن كانت لديك هدايا مخصصة بمعرّفات مختلفة، استخدم WHERE id = '...'.

BEGIN;

-- Common
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/rose_v1.mp4',      updated_at = now() WHERE name = 'Rose'        AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/rose_v1.mp4');
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/coffee_v1.mp4',    updated_at = now() WHERE name = 'Coffee'      AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/coffee_v1.mp4');
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/heart_v1.mp4',     updated_at = now() WHERE name = 'Heart'       AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/heart_v1.mp4');
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/candy_v1.mp4',     updated_at = now() WHERE name = 'Candy'       AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/candy_v1.mp4');

-- Special
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/perfume_v1.mp4',   updated_at = now() WHERE name = 'Perfume'     AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/perfume_v1.mp4');
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/mic_v1.mp4',       updated_at = now() WHERE name = 'Microphone'  AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/mic_v1.mp4');
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/fireworks_v1.mp4', updated_at = now() WHERE name = 'Fireworks'   AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/fireworks_v1.mp4');

-- Rare
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/crown_v1.mp4',     updated_at = now() WHERE name = 'Crown'       AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/crown_v1.mp4');
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/diamond_v1.mp4',   updated_at = now() WHERE name = 'Diamond'     AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/diamond_v1.mp4');
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/car_v1.mp4',       updated_at = now() WHERE name = 'Sports Car'  AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/car_v1.mp4');

-- Epic
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/yacht_v1.mp4',     updated_at = now() WHERE name = 'Yacht'       AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/yacht_v1.mp4');
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/falcon_v1.mp4',    updated_at = now() WHERE name = 'Falcon'      AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/falcon_v1.mp4');
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/ship_v1.mp4',      updated_at = now() WHERE name = 'Ship'        AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/ship_v1.mp4');

-- Legendary
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/castle_v1.mp4',    updated_at = now() WHERE name = 'Castle'      AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/castle_v1.mp4');
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/dragon_v1.mp4',    updated_at = now() WHERE name = 'Dragon'      AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/dragon_v1.mp4');
UPDATE public.gifts SET animation_url = '<PUBLIC_URL>/gifts/3d/universe_v1.mp4',  updated_at = now() WHERE name = 'Universe'    AND (animation_url IS DISTINCT FROM '<PUBLIC_URL>/gifts/3d/universe_v1.mp4');

COMMIT;

-- تحقق بعد التطبيق:
-- SELECT id, name, animation_url, is_active, price_gold, category
-- FROM public.gifts
-- ORDER BY sort_order, price_gold;
