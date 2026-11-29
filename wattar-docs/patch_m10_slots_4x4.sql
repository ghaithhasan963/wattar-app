-- M10.1: Slots 4x4 + Bonus Buy (توافق خلفي مع العقد القديم)
-- يوسّع التحقق/حساب RTP/الاحتمالات المعلنة لـ slots لدعم:
-- tiers[].count (3|4), tiers[].kind (line|scatter|bonus), paylines, bonus_buy.
-- لا يغير منطق الألعاب الأخرى.

CREATE OR REPLACE FUNCTION public.game_validate_settings(
  p_game_type public.game_type,
  p_settings jsonb,
  p_max_multiplier numeric
)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_sum numeric;
  v_count integer;
  v_item jsonb;
  v_rows integer;
  v_risk text;
  v_arr jsonb;
  v_i integer;
  v_value numeric;
  v_bonus jsonb;
  v_bonus_tiers jsonb;
  v_bonus_cost numeric;
BEGIN
  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'إعدادات اللعبة غير صالحة';
  END IF;

  IF p_game_type = 'wheel' THEN
    IF jsonb_typeof(p_settings -> 'segments') <> 'array' THEN
      RAISE EXCEPTION 'خانات العجلة مطلوبة';
    END IF;
    SELECT count(*), coalesce(sum((s ->> 'probability')::numeric), 0)
      INTO v_count, v_sum
    FROM jsonb_array_elements(p_settings -> 'segments') s;
    IF v_count < 2 OR v_count > 12 THEN
      RAISE EXCEPTION 'عدد خانات العجلة يجب أن يكون بين 2 و12';
    END IF;
    IF v_sum < 0.999 OR v_sum > 1.001 THEN
      RAISE EXCEPTION 'مجموع احتمالات العجلة يجب أن يساوي 1';
    END IF;
    FOR v_item IN SELECT s FROM jsonb_array_elements(p_settings -> 'segments') s LOOP
      v_value := (v_item ->> 'value')::numeric;
      IF v_value IS NULL OR v_value < 0 OR v_value > p_max_multiplier THEN
        RAISE EXCEPTION 'عائد الخانة يجب أن يكون بين 0 والمضاعف الأقصى';
      END IF;
      IF (v_item ->> 'probability')::numeric <= 0 OR (v_item ->> 'probability')::numeric > 1 THEN
        RAISE EXCEPTION 'احتمال الخانة يجب أن يكون بين 0 و1';
      END IF;
      IF coalesce(v_item ->> 'color', '') !~ '^#[0-9A-Fa-f]{6}$' THEN
        RAISE EXCEPTION 'لون الخانة غير صالح';
      END IF;
      IF char_length(coalesce(v_item ->> 'label', '')) NOT BETWEEN 1 AND 8 THEN
        RAISE EXCEPTION 'عنوان الخانة يجب أن يكون بين 1 و8 أحرف';
      END IF;
    END LOOP;

  ELSIF p_game_type = 'plinko' THEN
    v_rows := coalesce((p_settings ->> 'rows')::integer, 0);
    IF v_rows < 6 OR v_rows > 16 THEN
      RAISE EXCEPTION 'عدد صفوف بلانغو يجب أن يكون بين 6 و16';
    END IF;
    FOREACH v_risk IN ARRAY ARRAY['low', 'medium', 'high'] LOOP
      v_arr := p_settings -> 'multipliers' -> v_risk;
      IF v_arr IS NULL OR jsonb_typeof(v_arr) <> 'array' THEN
        RAISE EXCEPTION 'مضاعفات مستوى المخاطرة % مطلوبة', v_risk;
      END IF;
      IF jsonb_array_length(v_arr) <> v_rows + 1 THEN
        RAISE EXCEPTION 'عدد خانات بلانغو يجب أن يساوي الصفوف + 1';
      END IF;
      FOR v_i IN 0 .. v_rows LOOP
        v_value := (v_arr ->> v_i)::numeric;
        IF v_value IS NULL OR v_value < 0 OR v_value > p_max_multiplier THEN
          RAISE EXCEPTION 'مضاعف خانة بلانغو غير صالح';
        END IF;
      END LOOP;
    END LOOP;

  ELSIF p_game_type = 'slots' THEN
    IF jsonb_typeof(p_settings -> 'tiers') <> 'array' THEN
      RAISE EXCEPTION 'جدول جوائز Slots مطلوب';
    END IF;
    SELECT count(*), coalesce(sum((t ->> 'probability')::numeric), 0)
      INTO v_count, v_sum
    FROM jsonb_array_elements(p_settings -> 'tiers') t;
    IF v_count < 1 OR v_count > 12 THEN
      RAISE EXCEPTION 'عدد جوائز Slots يجب أن يكون بين 1 و12';
    END IF;
    IF v_sum > 1.0001 THEN
      RAISE EXCEPTION 'مجموع احتمالات جوائز Slots يجب ألا يتجاوز 1';
    END IF;
    FOR v_item IN SELECT t FROM jsonb_array_elements(p_settings -> 'tiers') t LOOP
      v_value := (v_item ->> 'multiplier')::numeric;
      IF v_value IS NULL OR v_value < 0 OR v_value > p_max_multiplier THEN
        RAISE EXCEPTION 'مضاعف جائزة Slots غير صالح';
      END IF;
      IF (v_item ->> 'probability')::numeric <= 0 OR (v_item ->> 'probability')::numeric > 1 THEN
        RAISE EXCEPTION 'احتمال جائزة Slots يجب أن يكون بين 0 و1';
      END IF;
      IF char_length(coalesce(v_item ->> 'symbol', '')) NOT BETWEEN 1 AND 8 THEN
        RAISE EXCEPTION 'رمز جائزة Slots غير صالح';
      END IF;
      IF v_item ? 'count' AND coalesce((v_item ->> 'count')::integer, 0) NOT IN (3, 4) THEN
        RAISE EXCEPTION 'عدد رموز جائزة Slots يجب أن يكون 3 أو 4';
      END IF;
      IF v_item ? 'kind' AND coalesce(v_item ->> 'kind', '') NOT IN ('line', 'scatter', 'bonus') THEN
        RAISE EXCEPTION 'نوع جائزة Slots غير صالح';
      END IF;
    END LOOP;
    IF p_settings ? 'loss_symbols' THEN
      IF jsonb_typeof(p_settings -> 'loss_symbols') <> 'array'
         OR jsonb_array_length(p_settings -> 'loss_symbols') < 4 THEN
        RAISE EXCEPTION 'رموز الخسارة في Slots يجب أن تكون 4 على الأقل';
      END IF;
    END IF;
    IF p_settings ? 'paylines' THEN
      IF jsonb_typeof(p_settings -> 'paylines') <> 'array' THEN
        RAISE EXCEPTION 'خطوط دفع Slots غير صالحة';
      END IF;
      FOR v_item IN SELECT p FROM jsonb_array_elements(p_settings -> 'paylines') p LOOP
        IF jsonb_typeof(v_item) <> 'array' OR jsonb_array_length(v_item) <> 4 THEN
          RAISE EXCEPTION 'كل خط دفع في Slots يجب أن يحتوي 4 مواضع';
        END IF;
        FOR v_i IN 0..3 LOOP
          v_value := (v_item ->> v_i)::numeric;
          IF v_value IS NULL OR v_value < 0 OR v_value > 3 OR v_value <> trunc(v_value) THEN
            RAISE EXCEPTION 'مواضع خط دفع Slots يجب أن تكون بين 0 و3';
          END IF;
        END LOOP;
      END LOOP;
    END IF;
    IF p_settings ? 'bonus_buy' THEN
      v_bonus := p_settings -> 'bonus_buy';
      IF jsonb_typeof(v_bonus) <> 'object' THEN
        RAISE EXCEPTION 'إعداد شراء البونص في Slots غير صالح';
      END IF;
      v_bonus_cost := coalesce((v_bonus ->> 'cost_multiplier')::numeric, (v_bonus ->> 'costMultiplier')::numeric, 60);
      IF v_bonus_cost < 1 OR v_bonus_cost > 500 THEN
        RAISE EXCEPTION 'تكلفة شراء البونص في Slots يجب أن تكون بين 1 و500';
      END IF;
      v_bonus_tiers := coalesce(v_bonus -> 'tiers', '[]'::jsonb);
      IF jsonb_typeof(v_bonus_tiers) <> 'array' THEN
        RAISE EXCEPTION 'جوائز شراء البونص في Slots غير صالحة';
      END IF;
      SELECT count(*), coalesce(sum((t ->> 'probability')::numeric), 0)
        INTO v_count, v_sum
      FROM jsonb_array_elements(v_bonus_tiers) t;
      IF v_count < 1 OR v_count > 12 THEN
        RAISE EXCEPTION 'عدد جوائز شراء البونص في Slots يجب أن يكون بين 1 و12';
      END IF;
      IF v_sum > 1.0001 THEN
        RAISE EXCEPTION 'مجموع احتمالات شراء البونص في Slots يجب ألا يتجاوز 1';
      END IF;
      FOR v_item IN SELECT t FROM jsonb_array_elements(v_bonus_tiers) t LOOP
        v_value := (v_item ->> 'multiplier')::numeric;
        IF v_value IS NULL OR v_value < 0 OR v_value > p_max_multiplier THEN
          RAISE EXCEPTION 'مضاعف جائزة البونص في Slots غير صالح';
        END IF;
        IF (v_item ->> 'probability')::numeric <= 0 OR (v_item ->> 'probability')::numeric > 1 THEN
          RAISE EXCEPTION 'احتمال جائزة البونص في Slots يجب أن يكون بين 0 و1';
        END IF;
      END LOOP;
    END IF;

  ELSIF p_game_type = 'dice' THEN
    IF coalesce((p_settings ->> 'min_value')::integer, 1) < 1
       OR coalesce((p_settings ->> 'max_value')::integer, 100) > 100
       OR coalesce((p_settings ->> 'min_value')::integer, 1) >= coalesce((p_settings ->> 'max_value')::integer, 100) THEN
      RAISE EXCEPTION 'نطاق النرد غير صالح';
    END IF;
    IF coalesce((p_settings ->> 'default_target')::integer, 50)
       NOT BETWEEN coalesce((p_settings ->> 'min_value')::integer, 1)
               AND coalesce((p_settings ->> 'max_value')::integer, 100) THEN
      RAISE EXCEPTION 'حد النرد الافتراضي خارج النطاق';
    END IF;

  ELSIF p_game_type = 'aviator' THEN
    IF p_settings ? 'instant_crash_probability' THEN
      v_value := (p_settings ->> 'instant_crash_probability')::numeric;
      IF v_value < 0 OR v_value > 0.5 THEN
        RAISE EXCEPTION 'احتمال الانهيار الفوري يجب أن يكون بين 0 و0.5';
      END IF;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.game_settings_odds(
  p_game_type public.game_type,
  p_settings jsonb,
  p_default_rtp numeric
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_rows integer;
  v_risk text;
  v_risks jsonb := '{}'::jsonb;
  v_mult jsonb;
  v_k integer;
  v_bonus jsonb;
  v_bonus_tiers jsonb;
  v_bonus_cost numeric;
  v_bonus_hit numeric;
  v_bonus_rtp numeric;
BEGIN
  IF p_game_type = 'wheel' THEN
    RETURN jsonb_build_object(
      'type', 'wheel',
      'rtp', public.game_settings_rtp('wheel', p_settings, p_default_rtp),
      'segments', (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'index', (s.ord - 1),
          'value', (s.item ->> 'value')::numeric,
          'probability', (s.item ->> 'probability')::numeric,
          'segment_rtp', round((s.item ->> 'probability')::numeric * (s.item ->> 'value')::numeric * 100, 2),
          'color', s.item ->> 'color',
          'label', s.item ->> 'label'
        ) ORDER BY s.ord), '[]'::jsonb)
        FROM jsonb_array_elements(coalesce(p_settings -> 'segments', '[]'::jsonb)) WITH ORDINALITY AS s(item, ord)
      )
    );
  ELSIF p_game_type = 'plinko' THEN
    v_rows := coalesce((p_settings ->> 'rows')::integer, 12);
    FOREACH v_risk IN ARRAY ARRAY['low', 'medium', 'high'] LOOP
      v_mult := p_settings -> 'multipliers' -> v_risk;
      IF v_mult IS NULL OR jsonb_typeof(v_mult) <> 'array' THEN
        CONTINUE;
      END IF;
      v_risks := v_risks || jsonb_build_object(v_risk, jsonb_build_object(
        'rtp', round((
          SELECT coalesce(sum(public.game_binomial_prob(v_rows, k) * coalesce((v_mult ->> k)::numeric, 0)), 0)
          FROM generate_series(0, v_rows) AS k
        ) * 100, 2),
        'slots', (
          SELECT coalesce(jsonb_agg(jsonb_build_object(
            'slot', k,
            'multiplier', coalesce((v_mult ->> k)::numeric, 0),
            'probability', public.game_binomial_prob(v_rows, k)
          ) ORDER BY k), '[]'::jsonb)
          FROM generate_series(0, v_rows) AS k
        )
      ));
    END LOOP;
    RETURN jsonb_build_object('type', 'plinko', 'rows', v_rows, 'risks', v_risks);
  ELSIF p_game_type = 'slots' THEN
    v_bonus := coalesce(p_settings -> 'bonus_buy', '{}'::jsonb);
    v_bonus_tiers := coalesce(v_bonus -> 'tiers', '[]'::jsonb);
    v_bonus_cost := greatest(1, coalesce((v_bonus ->> 'cost_multiplier')::numeric, (v_bonus ->> 'costMultiplier')::numeric, 60));
    SELECT coalesce(sum((t ->> 'probability')::numeric), 0),
           coalesce(sum((t ->> 'probability')::numeric * (t ->> 'multiplier')::numeric), 0)
      INTO v_bonus_hit, v_bonus_rtp
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_bonus_tiers) = 'array' THEN v_bonus_tiers ELSE '[]'::jsonb END) t;
    RETURN jsonb_build_object(
      'type', 'slots',
      'rtp', public.game_settings_rtp('slots', p_settings, p_default_rtp),
      'hit_rate', (
        SELECT coalesce(sum((t ->> 'probability')::numeric), 0)
        FROM jsonb_array_elements(coalesce(p_settings -> 'tiers', '[]'::jsonb)) t
      ),
      'tiers', coalesce(p_settings -> 'tiers', '[]'::jsonb),
      'paylines', coalesce(p_settings -> 'paylines', '[]'::jsonb),
      'bonus_buy', jsonb_build_object(
        'enabled', coalesce((v_bonus ->> 'enabled')::boolean, true),
        'cost_multiplier', v_bonus_cost,
        'hit_rate', v_bonus_hit,
        'theoretical_rtp', round((v_bonus_rtp / v_bonus_cost) * 100, 4),
        'tiers', CASE WHEN jsonb_typeof(v_bonus_tiers) = 'array' THEN v_bonus_tiers ELSE '[]'::jsonb END
      )
    );
  ELSIF p_game_type = 'dice' THEN
    RETURN jsonb_build_object(
      'type', 'dice',
      'rtp', round(coalesce(p_default_rtp, 0), 2),
      'min_value', coalesce((p_settings ->> 'min_value')::integer, 1),
      'max_value', coalesce((p_settings ->> 'max_value')::integer, 100),
      'formula', 'multiplier = (1 / p_win) * (rtp / 100)'
    );
  ELSE
    RETURN jsonb_build_object(
      'type', p_game_type::text,
      'rtp', round(coalesce(p_default_rtp, 0), 2),
      'formula', 'P(crash > x) = rtp / x'
    );
  END IF;
END;
$$;

-- تحديث إعدادات السلوت الحية إلى عقد 4x4 الآمن (إذا كانت ما زالت بالشكل القديم 3 tiers بدون paylines)
UPDATE public.game_configs
SET settings = jsonb_build_object(
  'loss_symbols', jsonb_build_array('🍋','🍇','🍀','🔷'),
  'paylines', jsonb_build_array(
    jsonb_build_array(1,1,1,1), jsonb_build_array(2,2,2,2), jsonb_build_array(0,0,0,0), jsonb_build_array(3,3,3,3),
    jsonb_build_array(0,1,2,3), jsonb_build_array(3,2,1,0), jsonb_build_array(1,0,0,1), jsonb_build_array(2,3,3,2),
    jsonb_build_array(0,1,1,0), jsonb_build_array(3,2,2,3)
  ),
  'tiers', jsonb_build_array(
    jsonb_build_object('symbol','🍒','multiplier',1.5,'probability',0.04,'count',3,'kind','line'),
    jsonb_build_object('symbol','🍒','multiplier',4,'probability',0.008,'count',4,'kind','line'),
    jsonb_build_object('symbol','🔔','multiplier',3,'probability',0.015,'count',3,'kind','line'),
    jsonb_build_object('symbol','🔔','multiplier',8,'probability',0.004,'count',4,'kind','line'),
    jsonb_build_object('symbol','⭐','multiplier',5,'probability',0.008,'count',3,'kind','line'),
    jsonb_build_object('symbol','⭐','multiplier',15,'probability',0.0015,'count',4,'kind','line'),
    jsonb_build_object('symbol','💎','multiplier',10,'probability',0.003,'count',3,'kind','line'),
    jsonb_build_object('symbol','💎','multiplier',30,'probability',0.0006,'count',4,'kind','line'),
    jsonb_build_object('symbol','🃏','multiplier',5,'probability',0.003,'count',3,'kind','scatter')
  ),
  'bonus_buy', jsonb_build_object(
    'enabled', true,
    'cost_multiplier', 60,
    'tiers', jsonb_build_array(
      jsonb_build_object('symbol','🍒','multiplier',8,'probability',0.16,'count',4,'kind','bonus'),
      jsonb_build_object('symbol','🔔','multiplier',20,'probability',0.08,'count',4,'kind','bonus'),
      jsonb_build_object('symbol','⭐','multiplier',45,'probability',0.035,'count',4,'kind','bonus'),
      jsonb_build_object('symbol','💎','multiplier',120,'probability',0.012,'count',4,'kind','bonus'),
      jsonb_build_object('symbol','🃏','multiplier',25,'probability',0.04,'count',3,'kind','scatter'),
      jsonb_build_object('symbol','🃏','multiplier',80,'probability',0.008,'count',4,'kind','scatter')
    )
  )
)
WHERE game_type = 'slots'
  AND NOT (settings ? 'paylines');
