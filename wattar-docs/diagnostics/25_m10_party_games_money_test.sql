-- ============================================================
-- diagnostics/25_m10_party_games_money_test.sql
-- اختبار مالي حقيقي لترحيل M10.2 — الألعاب الجماعية (لودو)
--   * يُشغَّل بعد patch_m10_party_games_enum.sql و patch_m10_party_games.sql
--   * داخل BEGIN … ROLLBACK: كل حركة رصيد حقيقية (is_test=false) لكنها تُلغى
--     بالكامل عند ROLLBACK، فلا يتغيّر أي رصيد ولا يبقى أي صف.
--   * الغرض: التحقق من الخصم مرة واحدة، الدفع مرة واحدة، والاسترداد مرة واحدة.
-- ============================================================
BEGIN;

CREATE TEMP TABLE _results (step text, expected text, actual text, ok boolean) ON COMMIT DROP;

DO $do$
DECLARE
  v_a uuid;
  v_b uuid;
  v_ba0 bigint;
  v_bb0 bigint;
  v_ba bigint;
  v_bb bigint;
  v_match jsonb;
  v_match_id uuid;
  v_code text;
  v_state jsonb;
  v_finish jsonb;
  v_after jsonb;
  v_count integer;
  v_sum bigint;
  v_ok boolean;
  v_actual text;
  v_key_c text := 'diag25c-' || replace(gen_random_uuid()::text, '-', '');
  v_key_j text := 'diag25j-' || replace(gen_random_uuid()::text, '-', '');
  v_key_s text := 'diag25s-' || replace(gen_random_uuid()::text, '-', '');
  v_key_f text := 'diag25f-' || replace(gen_random_uuid()::text, '-', '');
  v_key_l text := 'diag25l-' || replace(gen_random_uuid()::text, '-', '');
  v_key_e text := 'diag25e-' || replace(gen_random_uuid()::text, '-', '');
  v_key_c2 text := 'diag25C-' || replace(gen_random_uuid()::text, '-', '');
  v_key_e2 text := 'diag25E-' || replace(gen_random_uuid()::text, '-', '');
BEGIN
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'service_role')::text, true);

  -- ---------------------------------------------------------
  -- T00: اختيار مستخدمَين نشطين بالغَين برصيد كافٍ
  -- ---------------------------------------------------------
  SELECT u.id, u.balance_gold INTO v_a, v_ba0
  FROM public.users u
  WHERE u.status = 'active' AND u.adult_confirmed_at IS NOT NULL AND u.balance_gold >= 1000
  ORDER BY u.created_at LIMIT 1;
  SELECT u.id, u.balance_gold INTO v_b, v_bb0
  FROM public.users u
  WHERE u.status = 'active' AND u.adult_confirmed_at IS NOT NULL AND u.balance_gold >= 1000
    AND u.id <> v_a
  ORDER BY u.created_at LIMIT 1;

  IF v_a IS NULL OR v_b IS NULL THEN
    INSERT INTO _results VALUES ('T00', 'مستخدمان مؤهّلان', 'غير متوفر', false);
    RETURN;
  END IF;
  INSERT INTO _results VALUES ('T00', 'مستخدمان مؤهّلان',
    'a=' || left(v_a::text, 8) || '… b=' || left(v_b::text, 8) || '… ' ||
    'balA=' || v_ba0 || ' balB=' || v_bb0, true);

  -- ---------------------------------------------------------
  -- T01: إنشاء مباراة رهان 100 (is_test=false) → خصم واحد
  -- ---------------------------------------------------------
  v_match := public.create_party_match(
    v_a, 'ludo'::public.game_type, 100::bigint, false, 2::smallint, true, v_key_c
  );
  v_match_id := (v_match ->> 'match_id')::uuid;
  v_code := v_match ->> 'match_code';
  SELECT balance_gold INTO v_ba FROM public.users WHERE id = v_a;
  SELECT count(*) INTO v_count FROM public.wallet_transactions
  WHERE idempotency_key = 'party:' || v_match_id::text || ':entry:' || v_a::text;
  v_ok := (v_match ->> 'status') = 'waiting'
      AND (v_match ->> 'entry_fee')::bigint = 100
      AND v_ba = v_ba0 - 100
      AND v_count = 1;
  INSERT INTO _results VALUES ('T01', 'خصم رهان الدخول مرة واحدة',
    'bal=' || v_ba || ' entry_tx=' || v_count, v_ok);

  -- ---------------------------------------------------------
  -- T02: نفس مفتاح الإنشاء → نفس المباراة وبلا خصم ثانٍ
  -- ---------------------------------------------------------
  v_after := public.create_party_match(
    v_a, 'ludo'::public.game_type, 100::bigint, false, 2::smallint, true, v_key_c
  );
  SELECT balance_gold INTO v_ba FROM public.users WHERE id = v_a;
  SELECT count(*) INTO v_count FROM public.wallet_transactions
  WHERE idempotency_key = 'party:' || v_match_id::text || ':entry:' || v_a::text;
  v_ok := (v_after ->> 'match_id')::uuid = v_match_id AND v_ba = v_ba0 - 100 AND v_count = 1;
  INSERT INTO _results VALUES ('T02', 'مفتاح الإنشاء يمنع الخصم المزدوج',
    'bal=' || v_ba || ' same_id=' || ((v_after ->> 'match_id')::uuid = v_match_id)::text, v_ok);

  -- ---------------------------------------------------------
  -- T03: انضمام ب → خصم واحد لرهان الدخول
  -- ---------------------------------------------------------
  v_match := public.join_party_match(v_b, v_code, v_key_j);
  SELECT balance_gold INTO v_bb FROM public.users WHERE id = v_b;
  v_ok := jsonb_array_length(v_match -> 'players') = 2 AND v_bb = v_bb0 - 100;
  INSERT INTO _results VALUES ('T03', 'خصم انضمام الخصم مرة واحدة',
    'balB=' || v_bb || ' players=' || jsonb_array_length(v_match -> 'players'), v_ok);

  -- ---------------------------------------------------------
  -- T04: البداية → playing مع إسناد الدور
  -- ---------------------------------------------------------
  v_state := jsonb_build_object(
    'engine', 'ludo', 'version', 1, 'seats', jsonb_build_array(0, 2), 'turn', 0,
    'phase', 'roll', 'die', null, 'sixStreak', 0,
    'tokens', jsonb_build_object('0', jsonb_build_array(-1, -1, -1, -1), '2', jsonb_build_array(-1, -1, -1, -1)),
    'winner', null, 'message', ''
  );
  v_match := public.start_party_match(v_a, v_match_id, v_state, 'diag25seed');
  v_ok := (v_match ->> 'status') = 'playing' AND (v_match ->> 'state_version')::integer = 1
      AND (v_match ->> 'turn_user_id')::uuid = v_a;
  INSERT INTO _results VALUES ('T04', 'بدء لودو وإسناد الدور للمضيف',
    'status=' || (v_match ->> 'status'), v_ok);

  -- ---------------------------------------------------------
  -- T05: فوز A بحصة 190 من مجموع 200 → دفع واحد
  -- ---------------------------------------------------------
  v_finish := v_state || jsonb_build_object('phase', 'finished', 'winner', 0, 'message', 'فوز');
  v_after := public.apply_party_move(
    v_a, v_match_id, 1, '{"type":"finish"}'::jsonb, v_finish, null, true, v_a,
    jsonb_build_array(jsonb_build_object('user_id', v_a, 'amount', 190)),
    v_key_f, false
  );
  SELECT balance_gold INTO v_ba FROM public.users WHERE id = v_a;
  SELECT balance_gold INTO v_bb FROM public.users WHERE id = v_b;
  SELECT count(*) INTO v_count FROM public.wallet_transactions
  WHERE idempotency_key = 'party:' || v_match_id::text || ':payout:' || v_a::text;
  v_ok := (v_after ->> 'status') = 'completed'
      AND (v_after ->> 'winner_id')::uuid = v_a
      AND (v_after ->> 'payout_total')::bigint = 190
      AND v_ba = v_ba0 - 100 + 190
      AND v_bb = v_bb0 - 100
      AND v_count = 1;
  INSERT INTO _results VALUES ('T05', 'دفع الحصة مرة واحدة (190/200)',
    'balA=' || v_ba || ' balB=' || v_bb || ' payout_tx=' || v_count, v_ok);

  -- ---------------------------------------------------------
  -- T06: إعادة نفس الحركة → لا دفع ثانٍ
  -- ---------------------------------------------------------
  v_after := public.apply_party_move(
    v_a, v_match_id, 1, '{"type":"finish"}'::jsonb, v_finish, null, true, v_a,
    jsonb_build_array(jsonb_build_object('user_id', v_a, 'amount', 190)),
    v_key_f, false
  );
  SELECT balance_gold INTO v_ba FROM public.users WHERE id = v_a;
  v_ok := v_ba = v_ba0 - 100 + 190 AND (v_after ->> 'status') = 'completed';
  INSERT INTO _results VALUES ('T06', 'مفتاح الحركة يمنع الدفع المزدوج', 'balA=' || v_ba, v_ok);

  -- ---------------------------------------------------------
  -- T07: حركة بعد الانتهاء مرفوضة
  -- ---------------------------------------------------------
  v_ok := false;
  BEGIN
    PERFORM public.apply_party_move(
      v_a, v_match_id, 2, '{"type":"move","token":0}'::jsonb, v_finish, v_b, false, null,
      '[]'::jsonb, v_key_s, false
    );
    v_actual := 'لم يُرفض';
  EXCEPTION WHEN OTHERS THEN
    v_ok := SQLERRM LIKE '%قيد اللعب%';
    v_actual := SQLERRM;
  END;
  INSERT INTO _results VALUES ('T07', 'رفض أي حركة بعد الانتهاء', v_actual, v_ok);

  -- ---------------------------------------------------------
  -- T08: مغادرة غرفة الانتظار → استرداد كامل مرة واحدة
  -- ---------------------------------------------------------
  v_match := public.create_party_match(
    v_a, 'ludo'::public.game_type, 100::bigint, false, 2::smallint, true, v_key_c2
  );
  v_match_id := (v_match ->> 'match_id')::uuid;
  v_after := public.leave_party_match(v_a, v_match_id, v_key_l);
  SELECT balance_gold INTO v_ba FROM public.users WHERE id = v_a;
  SELECT count(*) INTO v_count FROM public.wallet_transactions
  WHERE idempotency_key = 'party:' || v_match_id::text || ':refund:' || v_a::text;
  v_ok := v_ba = v_ba0 - 100 + 190
      AND (v_after ->> 'status') = 'cancelled' AND v_count = 1;
  INSERT INTO _results VALUES ('T08', 'استرداد المغادرة مرة واحدة',
    'balA=' || v_ba || ' refund_tx=' || v_count, v_ok);

  -- ---------------------------------------------------------
  -- T09: تنظيف مباراة مهجورة → استرداد كامل
  -- ---------------------------------------------------------
  v_match := public.create_party_match(
    v_a, 'ludo'::public.game_type, 100::bigint, false, 2::smallint, true, v_key_e2
  );
  v_match_id := (v_match ->> 'match_id')::uuid;
  UPDATE public.game_matches SET created_at = now() - interval '3 hours' WHERE id = v_match_id;
  v_after := public.expire_party_matches(30, 120);
  SELECT balance_gold INTO v_ba FROM public.users WHERE id = v_a;
  v_ok := v_ba = v_ba0 - 100 + 190
      AND (v_after ->> 'expired')::integer >= 1
      AND (select status from public.game_matches where id = v_match_id) = 'expired';
  INSERT INTO _results VALUES ('T09', 'استرداد المباراة المهجورة',
    'balA=' || v_ba || ' expired=' || (v_after ->> 'expired'), v_ok);

  -- ---------------------------------------------------------
  -- T10: اتزان دفتر المحفظة لمباراة الفوز = -10 (عمولة المنصة)
  -- ---------------------------------------------------------
  SELECT coalesce(sum(amount), 0) INTO v_sum
  FROM public.wallet_transactions
  WHERE reference_type = 'game_match'
    AND idempotency_key LIKE 'party:%'
    AND metadata ->> 'match_code' = v_code;
  v_ok := v_sum = -10;
  INSERT INTO _results VALUES ('T10', 'صافي الحركة لمباراة الفوز = -10',
    'sum=' || v_sum, v_ok);

  -- ---------------------------------------------------------
  -- T11: الصافي النهائي المتوقع لكلا اللاعبَين
  -- ---------------------------------------------------------
  SELECT balance_gold INTO v_ba FROM public.users WHERE id = v_a;
  SELECT balance_gold INTO v_bb FROM public.users WHERE id = v_b;
  v_ok := v_ba = v_ba0 - 100 + 190 AND v_bb = v_bb0 - 100;
  INSERT INTO _results VALUES ('T11', 'الأرصدة النهائية كما هو متوقع',
    'balA=' || v_ba || ' (start ' || v_ba0 || ') balB=' || v_bb || ' (start ' || v_bb0 || ')', v_ok);

  -- حِفظ معرّفات اللاعبَين للتحقق بعد الـROLLBACK
  INSERT INTO _results VALUES ('T99', 'معرّفا اللاعبَين للتحقق بعد الإلغاء',
    'A=' || v_a::text || ' B=' || v_b::text || ' startA=' || v_ba0 || ' startB=' || v_bb0, true);

  PERFORM set_config('request.jwt.claims', '', true);
END $do$;

SELECT * FROM _results ORDER BY step;

ROLLBACK;
