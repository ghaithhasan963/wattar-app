-- ============================================================================
-- M10.2 — الألعاب الجماعية: توسعة تعداد نوع اللعبة
--
-- يُشغَّل هذا الملف **منفرداً** قبل patch_m10_party_games.sql.
-- سبب الفصل: PostgreSQL لا يسمح باستخدام قيمة enum جديدة في نفس المعاملة
-- التي أُضيفت فيها. النمط مطابق لـ patch_slots_enum.sql.
-- ============================================================================

ALTER TYPE public.game_type ADD VALUE IF NOT EXISTS 'ludo';
ALTER TYPE public.game_type ADD VALUE IF NOT EXISTS 'tictactoe';
