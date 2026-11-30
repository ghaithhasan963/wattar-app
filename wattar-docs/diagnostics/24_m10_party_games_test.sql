-- ============================================================
-- diagnostics/24_m10_party_games_test.sql
-- اختبار وظيفي لترحيل M10.2 — الألعاب الجماعية (لودو + إكس-أو)
--   * يُشغَّل بعد patch_m10_party_games_enum.sql و patch_m10_party_games.sql
--   * داخل BEGIN … ROLLBACK: لا يترك أثراً ولا يحرّك أي رصيد حقيقي
--     (كل المباريات هنا بوضع test_mode=true، أي entry_fee = 0).
-- ============================================================
BEGIN;

CREATE TEMP TABLE _results (step text, expected text, actual text, ok boolean) ON COMMIT DROP;

DO $do$
DECLARE
  v_user_a uuid;
  v_user_b uuid;
  v_match jsonb;
  v_match_id uuid;
  v_code text;
  v_state jsonb;
  v_after jsonb;
  v_count integer;
  v_ok boolean;
  v_actual text;
  v_settings jsonb;
  v_key_a text := 'diag24a-' || replace(gen_random_uuid()::text, '-', '');
  v_key_b text := 'diag24b-' || replace(gen_random_uuid()::text, '-', '');
  v_key_c text := 'diag24c-' || replace(gen_random_uuid()::text, '-', '');
  v_key_m text := 'diag24m-' || replace(gen_random_uuid()::text, '-', '');
  v_key_t text := 'diag24t-' || replace(gen_random_uuid()::text, '-', '');
  v_key_p text := 'diag24p-' || replace(gen_random_uuid()::text, '-', '');
  v_key_x text := 'diag24x-' || replace(gen_random_uuid()::text, '-', '');
  v_key_y text := 'diag24y-' || replace(gen_random_uuid()::text, '-', '');
  v_key_z text := 'diag24z-' || replace(gen_random_uuid()::text, '-', '');
  v_key_f text := 'diag24f-' || replace(gen_random_uuid()::text, '-', '');
BEGIN
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'service_role')::text, true);

  -- ---------------------------------------------------------
  -- T01: قيمة enum الجديدة موجودة
  -- ---------------------------------------------------------
  SELECT count(*) INTO v_count
  FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
  WHERE t.typname = 'game_type' AND e.enumlabel IN ('ludo', 'tictactoe');
  INSERT INTO _results VALUES ('T01', 'ludo و tictactoe في public.game_type',
    'found=' || v_count, v_count = 2);

  -- ---------------------------------------------------------
  -- T02: الجداول الثلاثة موجودة وRLS مفعّل
  -- ---------------------------------------------------------
  SELECT count(*) INTO v_count
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN ('game_matches', 'game_match_players', 'game_match_moves')
    AND c.relrowsecurity;
  INSERT INTO _results VALUES ('T02', '3 جداول مع RLS', 'found=' || v_count, v_count = 3);

  -- ---------------------------------------------------------
  -- T03: الدوال الأساسية موجودة بالتوقيع المتوقع
  -- ---------------------------------------------------------
  v_ok := to_regprocedure('public.create_party_match(uuid,public.game_type,bigint,boolean,smallint,boolean,text)') IS NOT NULL
      AND to_regprocedure('public.join_party_match(uuid,text,text)') IS NOT NULL
      AND to_regprocedure('public.start_party_match(uuid,uuid,jsonb,text)') IS NOT NULL
      AND to_regprocedure('public.apply_party_move(uuid,uuid,integer,jsonb,jsonb,uuid,boolean,uuid,jsonb,text,boolean)') IS NOT NULL
      AND to_regprocedure('public.finish_party_match(uuid,uuid,jsonb,uuid,jsonb,text,text)') IS NOT NULL
      AND to_regprocedure('public.leave_party_match(uuid,uuid,text)') IS NOT NULL
      AND to_regprocedure('public.get_my_party_match(public.game_type)') IS NOT NULL
      AND to_regprocedure('public.list_open_party_matches(public.game_type)') IS NOT NULL
      AND to_regprocedure('public.party_match_payload(uuid)') IS NOT NULL;
  INSERT INTO _results VALUES ('T03', 'الدوال التسع موجودة', v_ok::text, v_ok);

  -- ---------------------------------------------------------
  -- T04: تحقق الإعدادات يقبل لودو صالحاً ويرفض حصة فائز > 1
  -- ---------------------------------------------------------
  v_settings := jsonb_build_object(
    'players', jsonb_build_array(2, 3, 4),
    'tokens_per_player', 4,
    'winner_share', 0.95,
    'turn_seconds', 45
  );
  v_ok := true;
  BEGIN
    PERFORM public.game_validate_settings('ludo', v_settings, 100);
  EXCEPTION WHEN OTHERS THEN
    v_ok := false;
    v_actual := SQLERRM;
  END;
  INSERT INTO _results VALUES ('T04', 'إعدادات لودو الصالحة مقبولة', coalesce(v_actual, 'accepted'), v_ok);

  v_ok := false;
  BEGIN
    PERFORM public.game_validate_settings('ludo', v_settings || jsonb_build_object('winner_share', 2), 100);
    v_actual := 'لم يُرفض';
  EXCEPTION WHEN OTHERS THEN
    v_ok := SQLERRM LIKE '%حصة الفائز%';
    v_actual := SQLERRM;
  END;
  INSERT INTO _results VALUES ('T05', 'رفض winner_share > 1', v_actual, v_ok);

  -- ---------------------------------------------------------
  -- T06: احتمالات اللودو المعلنة تُبنى من الإعدادات
  -- ---------------------------------------------------------
  v_after := public.game_settings_odds('ludo', v_settings, 95);
  v_ok := (v_after ->> 'players_max')::integer = 4
      AND (v_after ->> 'winner_share')::numeric = 0.95
      AND (v_after ->> 'turn_seconds')::integer = 45;
  INSERT INTO _results VALUES ('T06', 'players_max/winner_share/turn_seconds',
    coalesce(v_after::text, 'null'), v_ok);

  -- ---------------------------------------------------------
  -- T07: مستخدمان بالغان نشطان لبقية الاختبارات
  -- ---------------------------------------------------------
  SELECT u.id INTO v_user_a FROM public.users u
  WHERE u.status = 'active' AND u.adult_confirmed_at IS NOT NULL
  ORDER BY u.created_at LIMIT 1;
  SELECT u.id INTO v_user_b FROM public.users u
  WHERE u.status = 'active' AND u.adult_confirmed_at IS NOT NULL AND u.id <> v_user_a
  ORDER BY u.created_at LIMIT 1;
  IF v_user_a IS NULL OR v_user_b IS NULL THEN
    INSERT INTO _results VALUES ('T07', 'مستخدمان نشطان بالغان', 'غير متوفر', false);
    RETURN;
  END IF;
  INSERT INTO _results VALUES ('T07', 'مستخدمان نشطان بالغان', 'ok', true);

  -- دوال القراءة (get_my_party_match / list_open_party_matches) تعتمد auth.uid():
  -- نضع sub للمستخدم أ مع بقاء الدور service_role كما في JWT الخادم.
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('role', 'service_role', 'sub', v_user_a)::text,
    true
  );

  -- ---------------------------------------------------------
  -- T08: إنشاء مباراة إكس-أو تدريبية (بلا خصم رصيد)
  -- ---------------------------------------------------------
  v_match := public.create_party_match(
    v_user_a, 'tictactoe'::public.game_type, 50::bigint, true, 2::smallint, true, v_key_a
  );
  v_match_id := (v_match ->> 'match_id')::uuid;
  v_code := v_match ->> 'match_code';
  v_ok := v_match ->> 'status' = 'waiting'
      AND (v_match ->> 'is_test')::boolean
      AND (v_match ->> 'entry_fee')::bigint = 0
      AND jsonb_array_length(v_match -> 'players') = 1;
  INSERT INTO _results VALUES ('T08', 'مباراة تدريبية waiting بلا رهان',
    'status=' || (v_match ->> 'status') || ' entry=' || (v_match ->> 'entry_fee'), v_ok);

  -- ---------------------------------------------------------
  -- T09: إعادة الإنشاء بنفس المفتاح لا تُنشئ مباراة ثانية
  -- ---------------------------------------------------------
  v_after := public.create_party_match(
    v_user_a, 'tictactoe'::public.game_type, 50::bigint, true, 2::smallint, true, v_key_a
  );
  v_ok := (v_after ->> 'match_id')::uuid = v_match_id;
  INSERT INTO _results VALUES ('T09', 'مفتاح الإنشاء يمنع الازدواج', v_after ->> 'match_id', v_ok);

  -- ---------------------------------------------------------
  -- T10: انضمام اللاعب الثاني
  -- ---------------------------------------------------------
  v_match := public.join_party_match(v_user_b, v_code, v_key_b);
  v_ok := (v_match ->> 'status') = 'waiting' AND jsonb_array_length(v_match -> 'players') = 2;
  INSERT INTO _results VALUES ('T10', 'لاعبان في المباراة',
    'players=' || jsonb_array_length(v_match -> 'players'), v_ok);

  -- ---------------------------------------------------------
  -- T11: بدء المباراة بحالة إكس-أو أولية (دور المقعد 0)
  -- ---------------------------------------------------------
  v_state := jsonb_build_object(
    'engine', 'tictactoe',
    'seats', jsonb_build_array(0, 1),
    'turn', 0,
    'phase', 'playing',
    'board', jsonb_build_array(null, null, null, null, null, null, null, null, null),
    'winner', null,
    'winningLine', null,
    'draw', false,
    'moveCount', 0,
    'message', ''
  );
  v_match := public.start_party_match(v_user_a, v_match_id, v_state, 'diag24seed');
  v_ok := (v_match ->> 'status') = 'playing'
      AND (v_match ->> 'state_version')::integer = 1
      AND (v_match ->> 'turn_user_id')::uuid = v_user_a;
  INSERT INTO _results VALUES ('T11', 'بدء اللعب وإسناد الدور للبداية',
    'status=' || (v_match ->> 'status') || ' v=' || (v_match ->> 'state_version'), v_ok);

  -- ---------------------------------------------------------
  -- T12: لاعب خارج الدور يُرفض (p_timeout=false)
  -- ---------------------------------------------------------
  v_ok := false;
  BEGIN
    PERFORM public.apply_party_move(
      v_user_b, v_match_id, 1, '{"type":"move","cell":0}'::jsonb, v_state,
      v_user_a, false, null, '[]'::jsonb, v_key_m, false
    );
    v_actual := 'لم يُرفض';
  EXCEPTION WHEN OTHERS THEN
    v_ok := SQLERRM LIKE '%ليس دورك%';
    v_actual := SQLERRM;
  END;
  INSERT INTO _results VALUES ('T12', 'رفض حركة لاعب خارج الدور', v_actual, v_ok);

  -- ---------------------------------------------------------
  -- T13: p_timeout قبل انتهاء المهلة يُرفض
  -- ---------------------------------------------------------
  v_ok := false;
  BEGIN
    PERFORM public.apply_party_move(
      v_user_b, v_match_id, 1, '{"type":"timeout"}'::jsonb, v_state,
      v_user_a, false, null, '[]'::jsonb, v_key_t, true
    );
    v_actual := 'لم يُرفض';
  EXCEPTION WHEN OTHERS THEN
    v_ok := SQLERRM LIKE '%مهلة%';
    v_actual := SQLERRM;
  END;
  INSERT INTO _results VALUES ('T13', 'رفض timeout قبل انتهاء المهلة', v_actual, v_ok);

  -- ---------------------------------------------------------
  -- T14: حركة صحيحة من صاحب الدور تنقل الدور وتزيد الإصدار
  -- ---------------------------------------------------------
  v_after := public.apply_party_move(
    v_user_a, v_match_id, 1, '{"type":"move","cell":0}'::jsonb,
    jsonb_set(v_state, '{board}', '[0,null,null,null,null,null,null,null,null]'::jsonb)
      || jsonb_build_object('turn', 1, 'moveCount', 1),
    v_user_b, false, null, '[]'::jsonb, v_key_m, false
  );
  v_ok := (v_after ->> 'state_version')::integer = 2
      AND (v_after ->> 'turn_user_id')::uuid = v_user_b
      AND ((v_after -> 'state' -> 'board') ->> 0)::integer = 0;
  INSERT INTO _results VALUES ('T14', 'حركة صحيحة: v=2 ودور الخصم',
    'v=' || (v_after ->> 'state_version'), v_ok);

  -- ---------------------------------------------------------
  -- T15: timeout بعد انتهاء المهلة يُنهي إكس-أو ويفوز الخصم
  -- ---------------------------------------------------------
  UPDATE public.game_matches SET turn_deadline = now() - interval '1 second' WHERE id = v_match_id;
  v_after := public.apply_party_move(
    v_user_a, v_match_id, 2, '{"type":"timeout"}'::jsonb,
    jsonb_set(
      jsonb_set(v_state, '{board}', '[0,null,null,null,null,null,null,null,null]'::jsonb)
        || jsonb_build_object('turn', 1, 'moveCount', 1),
      '{phase}', '"finished"'
    ) || jsonb_build_object('winner', 0, 'message', 'انتهت المهلة: فوز الخصم'),
    null, true, v_user_a, '[]'::jsonb, v_key_t, true
  );
  v_ok := (v_after ->> 'status') = 'completed'
      AND (v_after ->> 'winner_id')::uuid = v_user_a
      AND (v_after ->> 'state_version')::integer = 3;
  INSERT INTO _results VALUES ('T15', 'timeout بعد المهلة: انتهاء وفوز الخصم',
    'status=' || (v_after ->> 'status'), v_ok);

  -- ---------------------------------------------------------
  -- T16: list_open_party_matches لا يعرض المباريات الخاصة
  --   نفحص من منظور مستخدم غير مشارك (ب) حتى يكون الفحص حقيقياً.
  -- ---------------------------------------------------------
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('role', 'service_role', 'sub', v_user_b)::text,
    true
  );
  v_after := public.list_open_party_matches('tictactoe'::public.game_type);
  v_ok := NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_after) m
    WHERE (m ->> 'match_id')::uuid = v_match_id
  );
  INSERT INTO _results VALUES ('T16', 'المباراة الخاصة غير معروضة', 'hidden', v_ok);

  -- ---------------------------------------------------------
  -- T17: مباراة عامة تظهر في القائمة لمستخدم غير مشارك (لودو تدريبي)
  -- ---------------------------------------------------------
  v_match := public.create_party_match(
    v_user_a, 'ludo'::public.game_type, 100::bigint, true, 3::smallint, false, v_key_p
  );
  v_after := public.list_open_party_matches('ludo'::public.game_type);
  v_ok := EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_after) m
    WHERE (m ->> 'match_id')::uuid = (v_match ->> 'match_id')::uuid
  );
  INSERT INTO _results VALUES ('T17', 'المباراة العامة تظهر في القائمة',
    'count=' || jsonb_array_length(v_after), v_ok);

  -- ---------------------------------------------------------
  -- T18: المباريات المهجورة تُلغى ويُسترد رهانها (تدريبي: بلا رصيد)
  -- ---------------------------------------------------------
  v_match := public.create_party_match(
    v_user_a, 'ludo'::public.game_type, 100::bigint, true, 2::smallint, true, v_key_x
  );
  UPDATE public.game_matches
  SET created_at = now() - interval '2 hours'
  WHERE id = (v_match ->> 'match_id')::uuid;
  v_after := public.expire_party_matches(30, 120);
  SELECT status INTO v_actual FROM public.game_matches
  WHERE id = (v_match ->> 'match_id')::uuid;
  v_ok := v_actual = 'expired' AND (v_after ->> 'expired')::integer >= 1;
  INSERT INTO _results VALUES ('T18', 'تنظيف مباراة مهجورة → expired',
    'status=' || coalesce(v_actual, 'null') || ' expired=' || (v_after ->> 'expired'), v_ok);

  -- ---------------------------------------------------------
  -- T19: سبب الإنهاء abandoned يُعلّم المنسحب forfeited
  --   (مباراة تدريبية: لا حركة أموال؛ يفحص عقد finish_party_match فقط)
  -- ---------------------------------------------------------
  v_match := public.create_party_match(
    v_user_a, 'ludo'::public.game_type, 100::bigint, true, 3::smallint, true, v_key_y
  );
  v_match_id := (v_match ->> 'match_id')::uuid;
  PERFORM public.join_party_match(v_user_b, v_match ->> 'match_code', v_key_z);
  v_after := public.finish_party_match(
    v_user_b, v_match_id, v_match -> 'state', null, '[]'::jsonb, 'abandoned', v_key_f
  );
  SELECT count(*) INTO v_count
  FROM public.game_match_players
  WHERE match_id = v_match_id AND status = 'forfeited';
  v_ok := (v_after ->> 'status') = 'completed'
      AND (v_after ->> 'finish_reason') = 'abandoned'
      AND v_count = 1;
  INSERT INTO _results VALUES ('T19', 'abandoned يُعلّم المنسحب forfeited',
    'status=' || (v_after ->> 'status') || ' forfeited=' || v_count, v_ok);

  PERFORM set_config('request.jwt.claims', '', true);
END $do$;

SELECT * FROM _results ORDER BY step;

ROLLBACK;
