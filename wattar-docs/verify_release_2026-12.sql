-- ============================================================================
-- Wattar — فحص سريع بعد تطبيق ترحيلات 2026-12 (قراءة فقط، لا يعدل شيئاً)
-- يُلصق في Supabase SQL Editor ويعيد سطراً واحداً.
-- القيم المتوقعة: aviator_rtp=95 | features=52 | features_equipped=0 | rpcs=6 | enum=1
-- ============================================================================

SELECT
  (SELECT default_rtp
     FROM public.game_configs
    WHERE game_type = 'aviator') AS aviator_rtp,
  (SELECT count(*) FROM public.store_features) AS features,
  (SELECT count(*) FROM public.user_features) AS features_equipped,
  (
    SELECT count(*)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'list_store_features',
        'list_my_features',
        'purchase_wattar_feature',
        'equip_wattar_feature',
        'get_wattar_equipped_frame',
        'get_wattar_user_privileges'
      )
  ) AS rpcs,
  (
    SELECT count(*)
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'wallet_tx_type'
      AND e.enumlabel = 'store_purchase'
  ) AS enum;
