-- ============================================================================
-- M10.2 — الألعاب الجماعية والثنائية (Ludo + إكس-أو)
--
-- المتطلب: لعبة جماعية حقيقية (2..4 لاعبين) ولعبة ثنائية سريعة، بنفس مبادئ M9.4:
--   • كل النتائج والحسابات المالية على الخادم فقط.
--   • كل جولة/مباراة مسجّلة مستقلة (game_matches + game_match_players + game_match_moves).
--   • رهان الدخول يُخصم عبر record_wallet_transaction (gold) ولا يُدفع مرتين (idempotency).
--   • لا يُعاد استخدام play_game_with_points (مصمّمة لرهان لاعب واحد) بل تسوية مباراة مستقلة.
--
-- يعتمد على: patch_m10_party_games_enum.sql (يُشغَّل منفرداً قبله).
-- ============================================================================
begin;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ============================================================================
-- 1) إعدادات اللعبتين (صفوف game_configs)
-- ============================================================================
insert into public.game_configs (
  game_type, display_name, description_ar, icon, accent_color, sort_order,
  is_enabled, default_rtp, min_bet_gold, max_bet_gold, max_multiplier,
  min_age, requires_adult, test_mode_enabled, rules_ar, settings
) values
(
  'ludo',
  'لودو',
  'لعبة جماعية من 2 إلى 4 لاعبين. أخرِج قطعك بنرد الستة وأوصلها للمنزل قبل الجميع.',
  'dices',
  '#58D6C1',
  60,
  true, 95.00, 100, 100000, 4.00,
  18, true, true,
  'يبدأ كل لاعب بأربع قطع في قاعدته. الستة تُخرج قطعة وتُمنح دوراً إضافياً. الوقوف على قطعة خصم في خانة غير آمنة يعيدها إلى قاعدته. الفائز يأخذ حصة معلنة من مجموع الرهانات.',
  jsonb_build_object(
    'players', jsonb_build_array(2, 3, 4),
    'tokens_per_player', 4,
    'winner_share', 0.95,
    'turn_seconds', 45,
    'safe_cells', jsonb_build_array(0, 8, 13, 21, 26, 34, 39, 47),
    'capture_extra_turn', true
  )
),
(
  'tictactoe',
  'إكس-أو',
  'مباراة ثنائية سريعة على شبكة 3×3. من يصفّ ثلاثاً أولاً يفوز.',
  'grid-3x3',
  '#A947F5',
  70,
  true, 95.00, 50, 50000, 2.00,
  18, true, true,
  'لاعبان يتناوبان وضع علامته على شبكة 3×3. أول من يصفّ ثلاث علامات أفقياً أو عمودياً أو قطرياً يفوز. التعادل يُعيد رهان الدخول للطرفين.',
  jsonb_build_object(
    'winner_share', 0.95,
    'turn_seconds', 30,
    'board', 3,
    'draw_refund', true
  )
)
on conflict (game_type) do nothing;

-- ============================================================================
-- 2) تحقق إعدادات اللعبتين (يُدمج مع النسخة الحالية من game_validate_settings)
-- ============================================================================
create or replace function public.game_validate_settings(
  p_game_type public.game_type,
  p_settings jsonb,
  p_max_multiplier numeric
)
returns void
language plpgsql
immutable
as $$
declare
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
begin
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception 'إعدادات اللعبة غير صالحة';
  end if;

  if p_game_type = 'wheel' then
    if jsonb_typeof(p_settings -> 'segments') <> 'array' then
      raise exception 'خانات العجلة مطلوبة';
    end if;
    select count(*), coalesce(sum((s ->> 'probability')::numeric), 0)
      into v_count, v_sum
    from jsonb_array_elements(p_settings -> 'segments') s;
    if v_count < 2 or v_count > 12 then
      raise exception 'عدد خانات العجلة يجب أن يكون بين 2 و12';
    end if;
    if v_sum < 0.999 or v_sum > 1.001 then
      raise exception 'مجموع احتمالات العجلة يجب أن يساوي 1';
    end if;
    for v_item in select s from jsonb_array_elements(p_settings -> 'segments') s loop
      v_value := (v_item ->> 'value')::numeric;
      if v_value is null or v_value < 0 or v_value > p_max_multiplier then
        raise exception 'عائد الخانة يجب أن يكون بين 0 والمضاعف الأقصى';
      end if;
      if (v_item ->> 'probability')::numeric <= 0 or (v_item ->> 'probability')::numeric > 1 then
        raise exception 'احتمال الخانة يجب أن يكون بين 0 و1';
      end if;
      if coalesce(v_item ->> 'color', '') !~ '^#[0-9A-Fa-f]{6}$' then
        raise exception 'لون الخانة غير صالح';
      end if;
      if char_length(coalesce(v_item ->> 'label', '')) not between 1 and 8 then
        raise exception 'عنوان الخانة يجب أن يكون بين 1 و8 أحرف';
      end if;
    end loop;

  elsif p_game_type = 'plinko' then
    v_rows := coalesce((p_settings ->> 'rows')::integer, 0);
    if v_rows < 6 or v_rows > 16 then
      raise exception 'عدد صفوف بلانغو يجب أن يكون بين 6 و16';
    end if;
    foreach v_risk in array array['low', 'medium', 'high'] loop
      v_arr := p_settings -> 'multipliers' -> v_risk;
      if v_arr is null or jsonb_typeof(v_arr) <> 'array' then
        raise exception 'مضاعفات مستوى المخاطرة % مطلوبة', v_risk;
      end if;
      if jsonb_array_length(v_arr) <> v_rows + 1 then
        raise exception 'عدد خانات بلانغو يجب أن يساوي الصفوف + 1';
      end if;
      for v_i in 0 .. v_rows loop
        v_value := (v_arr ->> v_i)::numeric;
        if v_value is null or v_value < 0 or v_value > p_max_multiplier then
          raise exception 'مضاعف خانة بلانغو غير صالح';
        end if;
      end loop;
    end loop;

  elsif p_game_type = 'slots' then
    if jsonb_typeof(p_settings -> 'tiers') <> 'array' then
      raise exception 'جدول جوائز Slots مطلوب';
    end if;
    select count(*), coalesce(sum((t ->> 'probability')::numeric), 0)
      into v_count, v_sum
    from jsonb_array_elements(p_settings -> 'tiers') t;
    if v_count < 1 or v_count > 12 then
      raise exception 'عدد جوائز Slots يجب أن يكون بين 1 و12';
    end if;
    if v_sum > 1.0001 then
      raise exception 'مجموع احتمالات جوائز Slots يجب ألا يتجاوز 1';
    end if;
    for v_item in select t from jsonb_array_elements(p_settings -> 'tiers') t loop
      v_value := (v_item ->> 'multiplier')::numeric;
      if v_value is null or v_value < 0 or v_value > p_max_multiplier then
        raise exception 'مضاعف جائزة Slots غير صالح';
      end if;
      if (v_item ->> 'probability')::numeric <= 0 or (v_item ->> 'probability')::numeric > 1 then
        raise exception 'احتمال جائزة Slots يجب أن يكون بين 0 و1';
      end if;
      if char_length(coalesce(v_item ->> 'symbol', '')) not between 1 and 8 then
        raise exception 'رمز جائزة Slots غير صالح';
      end if;
      if v_item ? 'count' and coalesce((v_item ->> 'count')::integer, 0) not in (3, 4) then
        raise exception 'عدد رموز جائزة Slots يجب أن يكون 3 أو 4';
      end if;
      if v_item ? 'kind' and coalesce(v_item ->> 'kind', '') not in ('line', 'scatter', 'bonus') then
        raise exception 'نوع جائزة Slots غير صالح';
      end if;
    end loop;
    if p_settings ? 'loss_symbols' then
      if jsonb_typeof(p_settings -> 'loss_symbols') <> 'array'
         or jsonb_array_length(p_settings -> 'loss_symbols') < 4 then
        raise exception 'رموز الخسارة في Slots يجب أن تكون 4 على الأقل';
      end if;
    end if;
    if p_settings ? 'paylines' then
      if jsonb_typeof(p_settings -> 'paylines') <> 'array' then
        raise exception 'خطوط دفع Slots غير صالحة';
      end if;
      for v_item in select p from jsonb_array_elements(p_settings -> 'paylines') p loop
        if jsonb_typeof(v_item) <> 'array' or jsonb_array_length(v_item) <> 4 then
          raise exception 'كل خط دفع في Slots يجب أن يحتوي 4 مواضع';
        end if;
        for v_i in 0..3 loop
          v_value := (v_item ->> v_i)::numeric;
          if v_value is null or v_value < 0 or v_value > 3 or v_value <> trunc(v_value) then
            raise exception 'مواضع خط دفع Slots يجب أن تكون بين 0 و3';
          end if;
        end loop;
      end loop;
    end if;
    if p_settings ? 'bonus_buy' then
      v_bonus := p_settings -> 'bonus_buy';
      if jsonb_typeof(v_bonus) <> 'object' then
        raise exception 'إعداد شراء البونص في Slots غير صالح';
      end if;
      v_bonus_cost := coalesce((v_bonus ->> 'cost_multiplier')::numeric, (v_bonus ->> 'costMultiplier')::numeric, 60);
      if v_bonus_cost < 1 or v_bonus_cost > 500 then
        raise exception 'تكلفة شراء البونص في Slots يجب أن تكون بين 1 و500';
      end if;
      v_bonus_tiers := coalesce(v_bonus -> 'tiers', '[]'::jsonb);
      if jsonb_typeof(v_bonus_tiers) <> 'array' then
        raise exception 'جوائز شراء البونص في Slots غير صالحة';
      end if;
      select count(*), coalesce(sum((t ->> 'probability')::numeric), 0)
        into v_count, v_sum
      from jsonb_array_elements(v_bonus_tiers) t;
      if v_count < 1 or v_count > 12 then
        raise exception 'عدد جوائز شراء البونص في Slots يجب أن يكون بين 1 و12';
      end if;
      if v_sum > 1.0001 then
        raise exception 'مجموع احتمالات شراء البونص في Slots يجب ألا يتجاوز 1';
      end if;
      for v_item in select t from jsonb_array_elements(v_bonus_tiers) t loop
        v_value := (v_item ->> 'multiplier')::numeric;
        if v_value is null or v_value < 0 or v_value > p_max_multiplier then
          raise exception 'مضاعف جائزة البونص في Slots غير صالح';
        end if;
        if (v_item ->> 'probability')::numeric <= 0 or (v_item ->> 'probability')::numeric > 1 then
          raise exception 'احتمال جائزة البونص في Slots يجب أن يكون بين 0 و1';
        end if;
      end loop;
    end if;

  elsif p_game_type = 'dice' then
    if coalesce((p_settings ->> 'min_value')::integer, 1) < 1
       or coalesce((p_settings ->> 'max_value')::integer, 100) > 100
       or coalesce((p_settings ->> 'min_value')::integer, 1) >= coalesce((p_settings ->> 'max_value')::integer, 100) then
      raise exception 'نطاق النرد غير صالح';
    end if;
    if coalesce((p_settings ->> 'default_target')::integer, 50)
       not between coalesce((p_settings ->> 'min_value')::integer, 1)
               and coalesce((p_settings ->> 'max_value')::integer, 100) then
      raise exception 'حد النرد الافتراضي خارج النطاق';
    end if;

  elsif p_game_type = 'aviator' then
    if p_settings ? 'instant_crash_probability' then
      v_value := (p_settings ->> 'instant_crash_probability')::numeric;
      if v_value < 0 or v_value > 0.5 then
        raise exception 'احتمال الانهيار الفوري يجب أن يكون بين 0 و0.5';
      end if;
    end if;

  elsif p_game_type = 'ludo' or p_game_type = 'tictactoe' then
    v_value := coalesce((p_settings ->> 'winner_share')::numeric, 0.95);
    if v_value < 0.5 or v_value > 1 then
      raise exception 'حصة الفائز يجب أن تكون بين 0.5 و1';
    end if;
    v_value := coalesce((p_settings ->> 'turn_seconds')::numeric, 45);
    if v_value < 15 or v_value > 180 then
      raise exception 'مدة الدور يجب أن تكون بين 15 و180 ثانية';
    end if;
    if p_game_type = 'ludo' then
      v_value := coalesce((p_settings ->> 'tokens_per_player')::numeric, 4);
      if v_value <> 4 then
        raise exception 'عدد قطع اللاعب في Ludo يجب أن يكون 4';
      end if;
      if p_settings ? 'players' then
        if jsonb_typeof(p_settings -> 'players') <> 'array' then
          raise exception 'عدد لاعبي Ludo غير صالح';
        end if;
        for v_item in select p from jsonb_array_elements(p_settings -> 'players') p loop
          if (v_item #>> '{}')::integer not in (2, 3, 4) then
            raise exception 'عدد لاعبي Ludo يجب أن يكون 2 أو 3 أو 4';
          end if;
        end loop;
      end if;
    end if;
  end if;
end;
$$;

-- ============================================================================
-- 3) الاحتمالات المعلنة للعبتين (بدل صيغة Aviator في الفرع العام)
-- ============================================================================
create or replace function public.game_settings_odds(
  p_game_type public.game_type,
  p_settings jsonb,
  p_default_rtp numeric
)
returns jsonb
language plpgsql
immutable
as $$
declare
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
begin
  if p_game_type = 'wheel' then
    return jsonb_build_object(
      'type', 'wheel',
      'rtp', public.game_settings_rtp('wheel', p_settings, p_default_rtp),
      'segments', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'index', (s.ord - 1),
          'value', (s.item ->> 'value')::numeric,
          'probability', (s.item ->> 'probability')::numeric,
          'segment_rtp', round((s.item ->> 'probability')::numeric * (s.item ->> 'value')::numeric * 100, 2),
          'color', s.item ->> 'color',
          'label', s.item ->> 'label'
        ) order by s.ord), '[]'::jsonb)
        from jsonb_array_elements(coalesce(p_settings -> 'segments', '[]'::jsonb)) with ordinality as s(item, ord)
      )
    );
  elsif p_game_type = 'plinko' then
    v_rows := coalesce((p_settings ->> 'rows')::integer, 12);
    foreach v_risk in array array['low', 'medium', 'high'] loop
      v_mult := p_settings -> 'multipliers' -> v_risk;
      if v_mult is null or jsonb_typeof(v_mult) <> 'array' then
        continue;
      end if;
      v_risks := v_risks || jsonb_build_object(v_risk, jsonb_build_object(
        'rtp', round((
          select coalesce(sum(public.game_binomial_prob(v_rows, k) * coalesce((v_mult ->> k)::numeric, 0)), 0)
          from generate_series(0, v_rows) as k
        ) * 100, 2),
        'slots', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'slot', k,
            'multiplier', coalesce((v_mult ->> k)::numeric, 0),
            'probability', public.game_binomial_prob(v_rows, k)
          ) order by k), '[]'::jsonb)
          from generate_series(0, v_rows) as k
        )
      ));
    end loop;
    return jsonb_build_object('type', 'plinko', 'rows', v_rows, 'risks', v_risks);
  elsif p_game_type = 'slots' then
    v_bonus := coalesce(p_settings -> 'bonus_buy', '{}'::jsonb);
    v_bonus_tiers := coalesce(v_bonus -> 'tiers', '[]'::jsonb);
    v_bonus_cost := greatest(1, coalesce((v_bonus ->> 'cost_multiplier')::numeric, (v_bonus ->> 'costMultiplier')::numeric, 60));
    select coalesce(sum((t ->> 'probability')::numeric), 0),
           coalesce(sum((t ->> 'probability')::numeric * (t ->> 'multiplier')::numeric), 0)
      into v_bonus_hit, v_bonus_rtp
    from jsonb_array_elements(case when jsonb_typeof(v_bonus_tiers) = 'array' then v_bonus_tiers else '[]'::jsonb end) t;
    return jsonb_build_object(
      'type', 'slots',
      'rtp', public.game_settings_rtp('slots', p_settings, p_default_rtp),
      'hit_rate', (
        select coalesce(sum((t ->> 'probability')::numeric), 0)
        from jsonb_array_elements(coalesce(p_settings -> 'tiers', '[]'::jsonb)) t
      ),
      'tiers', coalesce(p_settings -> 'tiers', '[]'::jsonb),
      'paylines', coalesce(p_settings -> 'paylines', '[]'::jsonb),
      'bonus_buy', jsonb_build_object(
        'enabled', coalesce((v_bonus ->> 'enabled')::boolean, true),
        'cost_multiplier', v_bonus_cost,
        'hit_rate', v_bonus_hit,
        'theoretical_rtp', round((v_bonus_rtp / v_bonus_cost) * 100, 4),
        'tiers', case when jsonb_typeof(v_bonus_tiers) = 'array' then v_bonus_tiers else '[]'::jsonb end
      )
    );
  elsif p_game_type = 'dice' then
    return jsonb_build_object(
      'type', 'dice',
      'rtp', round(coalesce(p_default_rtp, 0), 2),
      'min_value', coalesce((p_settings ->> 'min_value')::integer, 1),
      'max_value', coalesce((p_settings ->> 'max_value')::integer, 100),
      'formula', 'multiplier = (1 / p_win) * (rtp / 100)'
    );
  elsif p_game_type = 'ludo' or p_game_type = 'tictactoe' then
    return jsonb_build_object(
      'type', p_game_type::text,
      'rtp', round(coalesce(p_default_rtp, 0), 2),
      'winner_share', coalesce((p_settings ->> 'winner_share')::numeric, 0.95),
      'players_min', 2,
      'players_max', case when p_game_type = 'ludo' then 4 else 2 end,
      'turn_seconds', coalesce((p_settings ->> 'turn_seconds')::integer, 45),
      'draw_refund', (p_game_type = 'tictactoe'),
      'mode', 'pot'
    );
  else
    return jsonb_build_object(
      'type', p_game_type::text,
      'rtp', round(coalesce(p_default_rtp, 0), 2),
      'formula', 'P(crash > x) = rtp / x'
    );
  end if;
end;
$$;

-- ============================================================================
-- 4) جداول المباريات (طبقة مستقلة عن الرهان الفردي)
-- ============================================================================
create table if not exists public.game_matches (
  id             uuid primary key default gen_random_uuid(),
  game_type      public.game_type not null,
  match_code     text not null,
  host_id        uuid not null references public.users(id) on delete cascade,
  bet_amount     bigint not null default 0 check (bet_amount >= 0),
  entry_fee      bigint not null default 0 check (entry_fee >= 0),
  is_test        boolean not null default false,
  is_private     boolean not null default true,
  max_players    smallint not null check (max_players between 2 and 4),
  seat_map       jsonb not null default '[]'::jsonb,
  status         text not null default 'waiting'
                 check (status in ('waiting', 'playing', 'completed', 'cancelled', 'expired')),
  state          jsonb not null default '{}'::jsonb,
  state_version  integer not null default 0,
  turn_user_id   uuid references public.users(id) on delete set null,
  turn_deadline  timestamptz,
  winner_id      uuid references public.users(id) on delete set null,
  payout_total   bigint not null default 0 check (payout_total >= 0),
  rtp_applied    numeric(5,2),
  seed           text,
  creation_key   text,
  created_at     timestamptz not null default now(),
  started_at     timestamptz,
  ended_at       timestamptz,
  metadata       jsonb not null default '{}'::jsonb
);

create unique index if not exists uq_game_matches_active_code
  on public.game_matches (match_code) where status in ('waiting', 'playing');
create unique index if not exists uq_game_matches_creation
  on public.game_matches (host_id, creation_key) where creation_key is not null;
create index if not exists idx_game_matches_game_status
  on public.game_matches (game_type, status, created_at desc);
create index if not exists idx_game_matches_turn_deadline
  on public.game_matches (turn_deadline) where status = 'playing';

create table if not exists public.game_match_players (
  match_id    uuid not null references public.game_matches(id) on delete cascade,
  user_id     uuid not null references public.users(id) on delete cascade,
  seat        smallint not null check (seat between 0 and 3),
  status      text not null default 'joined' check (status in ('joined', 'left', 'forfeited')),
  is_ready    boolean not null default false,
  entry_tx_id uuid,
  payout      bigint not null default 0 check (payout >= 0),
  joined_at   timestamptz not null default now(),
  left_at     timestamptz,
  primary key (match_id, user_id),
  unique (match_id, seat)
);

create index if not exists idx_game_match_players_user
  on public.game_match_players (user_id, joined_at desc);

create table if not exists public.game_match_moves (
  id              bigserial primary key,
  match_id        uuid not null references public.game_matches(id) on delete cascade,
  user_id         uuid not null references public.users(id) on delete cascade,
  seq             integer not null,
  idempotency_key text not null,
  state_version   integer not null,
  move            jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  unique (match_id, idempotency_key),
  unique (match_id, seq)
);

create index if not exists idx_game_match_moves_match
  on public.game_match_moves (match_id, seq);

-- ============================================================================
-- 5) الحماية: RLS + منع الكتابة المباشرة + قراءة اللاعبين فقط
-- ============================================================================
alter table public.game_matches enable row level security;
alter table public.game_match_players enable row level security;
alter table public.game_match_moves enable row level security;

revoke all on public.game_matches from public, anon, authenticated;
revoke all on public.game_match_players from public, anon, authenticated;
revoke all on public.game_match_moves from public, anon, authenticated;
revoke all on sequence public.game_match_moves_id_seq from public, anon, authenticated;

grant select on public.game_matches to authenticated;
grant select on public.game_match_players to authenticated;
grant select on public.game_match_moves to authenticated;

create or replace function public.is_party_match_player(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.game_match_players p
    where p.match_id = p_match_id and p.user_id = auth.uid()
  );
$$;

revoke all on function public.is_party_match_player(uuid) from public, anon;
grant execute on function public.is_party_match_player(uuid) to authenticated, service_role;

drop policy if exists party_matches_player_read on public.game_matches;
create policy party_matches_player_read
  on public.game_matches for select to authenticated
  using (public.is_party_match_player(id));

drop policy if exists party_players_player_read on public.game_match_players;
create policy party_players_player_read
  on public.game_match_players for select to authenticated
  using (public.is_party_match_player(match_id));

drop policy if exists party_moves_player_read on public.game_match_moves;
create policy party_moves_player_read
  on public.game_match_moves for select to authenticated
  using (public.is_party_match_player(match_id));

-- Realtime: تحديثات المباراة والمقاعد فقط (الحركات تُقرأ عبر حالة المباراة)
do $do$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_matches'
  ) then
    execute 'alter publication supabase_realtime add table public.game_matches';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_match_players'
  ) then
    execute 'alter publication supabase_realtime add table public.game_match_players';
  end if;
end
$do$;

-- ============================================================================
-- 6) حِزمة إرجاع المباراة (شكل واحد لكل الدوال)
-- ============================================================================
create or replace function public.party_match_payload(p_match_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'match_id', m.id,
    'match_code', m.match_code,
    'game_type', m.game_type,
    'status', m.status,
    'bet_amount', m.bet_amount,
    'entry_fee', m.entry_fee,
    'is_test', m.is_test,
    'is_private', m.is_private,
    'max_players', m.max_players,
    'seat_map', m.seat_map,
    'state', m.state,
    'state_version', m.state_version,
    'turn_user_id', m.turn_user_id,
    'turn_deadline', m.turn_deadline,
    'winner_id', m.winner_id,
    'payout_total', m.payout_total,
    'rtp_applied', m.rtp_applied,
    'finish_reason', m.metadata ->> 'finish_reason',
    'created_at', m.created_at,
    'started_at', m.started_at,
    'ended_at', m.ended_at,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', p.user_id,
        'seat', p.seat,
        'status', p.status,
        'is_ready', p.is_ready,
        'payout', p.payout,
        'display_name', u.display_name,
        'avatar_url', u.avatar_url,
        'level', u.level
      ) order by p.seat)
      from public.game_match_players p
      join public.users u on u.id = p.user_id
      where p.match_id = m.id
    ), '[]'::jsonb)
  )
  from public.game_matches m
  where m.id = p_match_id;
$$;

revoke all on function public.party_match_payload(uuid) from public, anon, authenticated;
grant execute on function public.party_match_payload(uuid) to service_role;

-- ============================================================================
-- 7) خريطة المقاعد حسب اللعبة وعدد اللاعبين
-- ============================================================================
create or replace function public.party_seat_map(p_game_type public.game_type, p_max_players integer)
returns jsonb
language sql
immutable
as $$
  select case
    when p_game_type = 'tictactoe' then '[0, 1]'::jsonb
    when p_max_players = 2 then '[0, 2]'::jsonb
    when p_max_players = 3 then '[0, 1, 2]'::jsonb
    else '[0, 1, 2, 3]'::jsonb
  end;
$$;

revoke all on function public.party_seat_map(public.game_type, integer) from public, anon, authenticated;
grant execute on function public.party_seat_map(public.game_type, integer) to service_role;

-- ============================================================================
-- 8) إنشاء مباراة + حجز رهان الدخول
-- ============================================================================
create or replace function public.create_party_match(
  p_user_id uuid,
  p_game_type public.game_type,
  p_bet_amount bigint,
  p_test_mode boolean,
  p_max_players smallint,
  p_is_private boolean,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_config public.game_configs%rowtype;
  v_gate jsonb;
  v_user public.users%rowtype;
  v_existing public.game_matches%rowtype;
  v_match_id uuid;
  v_code text;
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_attempt integer := 0;
  v_seat_map jsonb;
  v_entry bigint;
  v_tx uuid;
  v_i integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'غير مصرح بتنفيذ العملية';
  end if;
  if p_user_id is null or p_game_type is null then
    raise exception 'بيانات المباراة غير صالحة';
  end if;
  if p_game_type <> 'ludo' and p_game_type <> 'tictactoe' then
    raise exception 'هذه اللعبة لا تدعم المباريات';
  end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{10,100}$' then
    raise exception 'مفتاح منع التكرار غير صالح';
  end if;
  if p_max_players is null or p_max_players < 2 or p_max_players > 4 then
    raise exception 'عدد اللاعبين غير صالح';
  end if;
  if p_game_type = 'tictactoe' and p_max_players <> 2 then
    raise exception 'إكس-أو للاعبَين فقط';
  end if;
  if p_bet_amount is null or p_bet_amount < 1 then
    raise exception 'قيمة الرهان غير صالحة';
  end if;

  -- إعادة الطلب نفسه لا تُنشئ مباراة ثانية ولا تخصم مرتين.
  select * into v_existing
  from public.game_matches
  where host_id = p_user_id and creation_key = p_idempotency_key
    and status in ('waiting', 'playing')
  order by created_at desc
  limit 1;
  if found then
    return public.party_match_payload(v_existing.id);
  end if;

  select * into v_config from public.game_configs where game_type = p_game_type;
  if not found or not v_config.is_enabled or v_config.archived_at is not null then
    raise exception 'اللعبة غير متاحة';
  end if;
  if p_bet_amount < v_config.min_bet_gold or p_bet_amount > v_config.max_bet_gold then
    raise exception 'الرهان خارج الحدود المسموحة';
  end if;

  v_gate := public.game_play_gate(p_user_id, p_game_type);
  if coalesce((v_gate ->> 'allowed')::boolean, false) is not true then
    raise exception 'اللعبة غير متاحة لحسابك';
  end if;

  select * into v_user from public.users where id = p_user_id for update;
  if not found or v_user.status <> 'active' or v_user.adult_confirmed_at is null then
    raise exception 'الحساب غير متاح أو لم يُؤكّد العمر';
  end if;

  v_seat_map := public.party_seat_map(p_game_type, p_max_players);
  v_entry := case when coalesce(p_test_mode, false) then 0 else p_bet_amount end;

  if not coalesce(p_test_mode, false) and v_user.balance_gold < v_entry then
    raise exception 'رصيد Coin غير كافٍ';
  end if;

  loop
    v_attempt := v_attempt + 1;
    if v_attempt > 12 then
      raise exception 'تعذّر توليد رمز مباراة';
    end if;
    v_code := '';
    for v_i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1);
    end loop;
    exit when not exists (
      select 1 from public.game_matches
      where match_code = v_code and status in ('waiting', 'playing')
    );
  end loop;

  insert into public.game_matches (
    game_type, match_code, host_id, bet_amount, entry_fee, is_test, is_private,
    max_players, seat_map, status, creation_key, rtp_applied
  ) values (
    p_game_type, v_code, p_user_id, p_bet_amount, v_entry, coalesce(p_test_mode, false),
    coalesce(p_is_private, true), p_max_players, v_seat_map, 'waiting', p_idempotency_key,
    v_config.default_rtp
  ) returning id into v_match_id;

  if v_entry > 0 then
    v_tx := public.record_wallet_transaction(
      p_user_id,
      'bet'::public.wallet_tx_type,
      -v_entry,
      'gold',
      null,
      'party:' || v_match_id::text || ':entry:' || p_user_id::text,
      'game_match',
      v_match_id,
      jsonb_build_object('game_type', p_game_type, 'match_code', v_code, 'kind', 'entry'),
      'game-party',
      'party_match_entry',
      null,
      'system',
      null,
      null,
      'normal',
      null
    );
  end if;

  insert into public.game_match_players (match_id, user_id, seat, entry_tx_id, is_ready)
  values (v_match_id, p_user_id, (v_seat_map ->> 0)::smallint, v_tx, true);

  return public.party_match_payload(v_match_id);
end;
$$;

revoke all on function public.create_party_match(uuid, public.game_type, bigint, boolean, smallint, boolean, text)
  from public, anon, authenticated;
grant execute on function public.create_party_match(uuid, public.game_type, bigint, boolean, smallint, boolean, text)
  to service_role;

-- ============================================================================
-- 9) الانضمام برمز المباراة
-- ============================================================================
create or replace function public.join_party_match(
  p_user_id uuid,
  p_match_code text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.game_matches%rowtype;
  v_user public.users%rowtype;
  v_existing public.game_match_players%rowtype;
  v_count integer;
  v_seat smallint;
  v_tx uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'غير مصرح بتنفيذ العملية';
  end if;
  if p_user_id is null or p_match_code is null or length(trim(p_match_code)) <> 6 then
    raise exception 'رمز المباراة غير صالح';
  end if;

  select * into v_match
  from public.game_matches
  where match_code = upper(trim(p_match_code))
  for update;

  if not found then
    raise exception 'لا توجد مباراة بهذا الرمز';
  end if;
  if v_match.status = 'playing' or v_match.status = 'completed' then
    -- العضو العائد يستلم الحالة، وغيره يُرفض.
    if exists (
      select 1 from public.game_match_players
      where match_id = v_match.id and user_id = p_user_id and status <> 'left'
    ) then
      return public.party_match_payload(v_match.id);
    end if;
    raise exception 'المباراة بدأت بالفعل';
  end if;
  if v_match.status <> 'waiting' then
    raise exception 'المباراة غير متاحة للانضمام';
  end if;

  select * into v_existing
  from public.game_match_players
  where match_id = v_match.id and user_id = p_user_id;
  if found then
    return public.party_match_payload(v_match.id);
  end if;

  select count(*) into v_count
  from public.game_match_players
  where match_id = v_match.id and status <> 'left';
  if v_count >= v_match.max_players then
    raise exception 'المباراة مكتملة';
  end if;

  select (s.value)::smallint into v_seat
  from jsonb_array_elements_text(v_match.seat_map) as s(value)
  where (s.value)::smallint not in (
    select seat from public.game_match_players where match_id = v_match.id
  )
  order by (s.value)::smallint
  limit 1;

  if v_seat is null then
    raise exception 'لا يوجد مقعد متاح';
  end if;

  select * into v_user from public.users where id = p_user_id for update;
  if not found or v_user.status <> 'active' or v_user.adult_confirmed_at is null then
    raise exception 'الحساب غير متاح أو لم يُؤكّد العمر';
  end if;

  if v_match.entry_fee > 0 then
    if v_user.balance_gold < v_match.entry_fee then
      raise exception 'رصيد Coin غير كافٍ';
    end if;
    v_tx := public.record_wallet_transaction(
      p_user_id,
      'bet'::public.wallet_tx_type,
      -v_match.entry_fee,
      'gold',
      null,
      'party:' || v_match.id::text || ':entry:' || p_user_id::text,
      'game_match',
      v_match.id,
      jsonb_build_object('game_type', v_match.game_type, 'match_code', v_match.match_code, 'kind', 'entry'),
      'game-party',
      'party_match_entry',
      null,
      'system',
      null,
      null,
      'normal',
      null
    );
  end if;

  insert into public.game_match_players (match_id, user_id, seat, entry_tx_id, is_ready)
  values (v_match.id, p_user_id, v_seat, v_tx, true);

  return public.party_match_payload(v_match.id);
end;
$$;

revoke all on function public.join_party_match(uuid, text, text) from public, anon, authenticated;
grant execute on function public.join_party_match(uuid, text, text) to service_role;

-- ============================================================================
-- 10) بدء المباراة (الحالة تأتي من محرك الخادم)
-- ============================================================================
create or replace function public.start_party_match(
  p_user_id uuid,
  p_match_id uuid,
  p_state jsonb,
  p_seed text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.game_matches%rowtype;
  v_count integer;
  v_seat integer;
  v_turn_user uuid;
  v_seconds integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'غير مصرح بتنفيذ العملية';
  end if;
  if p_match_id is null or p_state is null or jsonb_typeof(p_state) <> 'object' then
    raise exception 'بيانات بدء المباراة غير صالحة';
  end if;

  select * into v_match from public.game_matches where id = p_match_id for update;
  if not found then
    raise exception 'المباراة غير موجودة';
  end if;
  if v_match.status <> 'waiting' then
    return public.party_match_payload(v_match.id);
  end if;
  if not exists (
    select 1 from public.game_match_players
    where match_id = v_match.id and user_id = p_user_id and status = 'joined'
  ) then
    raise exception 'أنت لست ضمن هذه المباراة';
  end if;

  select count(*) into v_count
  from public.game_match_players
  where match_id = v_match.id and status = 'joined';
  if v_count < 2 then
    raise exception 'تحتاج لاعبَين على الأقل';
  end if;

  v_seat := coalesce((p_state ->> 'turn')::integer, 0);
  select user_id into v_turn_user
  from public.game_match_players
  where match_id = v_match.id and seat = v_seat and status = 'joined';
  if v_turn_user is null then
    raise exception 'دور البداية غير صالح';
  end if;

  select coalesce((settings ->> 'turn_seconds')::integer, 45) into v_seconds
  from public.game_configs where game_type = v_match.game_type;

  update public.game_matches set
    status = 'playing',
    state = p_state,
    state_version = 1,
    seed = coalesce(p_seed, replace(gen_random_uuid()::text, '-', '')),
    turn_user_id = v_turn_user,
    turn_deadline = now() + make_interval(secs => coalesce(v_seconds, 45)),
    started_at = now()
  where id = v_match.id;

  return public.party_match_payload(v_match.id);
end;
$$;

revoke all on function public.start_party_match(uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.start_party_match(uuid, uuid, jsonb, text) to service_role;

-- ============================================================================
-- 11) تطبيق حركة (ذرّية + منع تكرار + تسوية عند النهاية)
-- ============================================================================
-- النسخة السابقة (بلا p_timeout) تُزال قبل إنشاء التوقيع الجديد.
drop function if exists public.apply_party_move(uuid, uuid, integer, jsonb, jsonb, uuid, boolean, uuid, jsonb, text);
create or replace function public.apply_party_move(
  p_user_id uuid,
  p_match_id uuid,
  p_expected_version integer,
  p_move jsonb,
  p_state jsonb,
  p_turn_user_id uuid,
  p_finished boolean,
  p_winner_user_id uuid,
  p_payouts jsonb,
  p_idempotency_key text,
  p_timeout boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.game_matches%rowtype;
  v_existing public.game_match_moves%rowtype;
  v_player_count integer;
  v_pot bigint;
  v_total bigint := 0;
  v_payout jsonb;
  v_uid uuid;
  v_amount bigint;
  v_seconds integer;
  v_turn_user uuid;
  v_actor uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'غير مصرح بتنفيذ العملية';
  end if;
  if p_match_id is null or p_state is null or jsonb_typeof(p_state) <> 'object' then
    raise exception 'بيانات الحركة غير صالحة';
  end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{10,100}$' then
    raise exception 'مفتاح منع التكرار غير صالح';
  end if;

  select * into v_match from public.game_matches where id = p_match_id for update;
  if not found then
    raise exception 'المباراة غير موجودة';
  end if;

  -- إعادة إرسال الحركة نفسها: لا تطبيق ثانٍ ولا دفع ثانٍ.
  select * into v_existing
  from public.game_match_moves
  where match_id = p_match_id and idempotency_key = p_idempotency_key;
  if found then
    return public.party_match_payload(p_match_id);
  end if;

  if v_match.status <> 'playing' then
    raise exception 'المباراة ليست قيد اللعب';
  end if;
  if v_match.state_version <> p_expected_version then
    raise exception 'تغيّرت حالة المباراة، حدّث الشاشة';
  end if;
  if coalesce(p_timeout, false) then
    -- إنهاء الدور من قِبل أي مشارك بعد انتهاء المهلة فقط (لا يُقبل قبلها).
    if v_match.turn_deadline is null or now() < v_match.turn_deadline then
      raise exception 'لم تنتهِ مهلة الدور بعد';
    end if;
    v_actor := v_match.turn_user_id;
  else
    if v_match.turn_user_id is distinct from p_user_id then
      raise exception 'ليس دورك في هذه المباراة';
    end if;
    v_actor := p_user_id;
  end if;

  insert into public.game_match_moves (match_id, user_id, seq, idempotency_key, state_version, move)
  values (p_match_id, v_actor, p_expected_version, p_idempotency_key, p_expected_version, coalesce(p_move, '{}'::jsonb));

  select coalesce((settings ->> 'turn_seconds')::integer, 45) into v_seconds
  from public.game_configs where game_type = v_match.game_type;

  if coalesce(p_finished, false) then
    v_turn_user := null;
  else
    v_turn_user := p_turn_user_id;
    if v_turn_user is null or not exists (
      select 1 from public.game_match_players
      where match_id = p_match_id and user_id = v_turn_user and status = 'joined'
    ) then
      raise exception 'اللاعب التالي غير صالح';
    end if;
  end if;

  if coalesce(p_finished, false) and not v_match.is_test and p_payouts is not null then
    if jsonb_typeof(p_payouts) <> 'array' then
      raise exception 'بيانات الدفع غير صالحة';
    end if;
    select count(*) into v_player_count
    from public.game_match_players
    where match_id = p_match_id and status <> 'left';
    v_pot := v_match.entry_fee * greatest(v_player_count, 1);

    for v_payout in select * from jsonb_array_elements(p_payouts) loop
      v_uid := (v_payout ->> 'user_id')::uuid;
      v_amount := coalesce((v_payout ->> 'amount')::bigint, 0);
      if v_amount < 0 then
        raise exception 'مبلغ الدفع غير صالح';
      end if;
      if v_amount > 0 then
        if not exists (
          select 1 from public.game_match_players
          where match_id = p_match_id and user_id = v_uid
        ) then
          raise exception 'الدفع لغير مشارك';
        end if;
        perform public.record_wallet_transaction(
          v_uid,
          'win'::public.wallet_tx_type,
          v_amount,
          'gold',
          null,
          'party:' || p_match_id::text || ':payout:' || v_uid::text,
          'game_match',
          p_match_id,
          jsonb_build_object('game_type', v_match.game_type, 'match_code', v_match.match_code, 'kind', 'payout'),
          'game-party',
          'party_match_payout',
          null,
          'system',
          null,
          null,
          'normal',
          null
        );
        update public.game_match_players
        set payout = v_amount
        where match_id = p_match_id and user_id = v_uid;
        v_total := v_total + v_amount;
      end if;
    end loop;

    if v_total > v_pot then
      raise exception 'مجموع الدفعات يتجاوز مجموع الرهانات';
    end if;
  end if;

  update public.game_matches set
    state = p_state,
    state_version = p_expected_version + 1,
    turn_user_id = v_turn_user,
    turn_deadline = case
      when coalesce(p_finished, false) then null
      else now() + make_interval(secs => coalesce(v_seconds, 45))
    end,
    status = case when coalesce(p_finished, false) then 'completed' else 'playing' end,
    winner_id = case when coalesce(p_finished, false) then p_winner_user_id else winner_id end,
    payout_total = payout_total + v_total,
    ended_at = case when coalesce(p_finished, false) then now() else ended_at end
  where id = p_match_id;

  return public.party_match_payload(p_match_id);
end;
$$;

revoke all on function public.apply_party_move(uuid, uuid, integer, jsonb, jsonb, uuid, boolean, uuid, jsonb, text, boolean)
  from public, anon, authenticated;
grant execute on function public.apply_party_move(uuid, uuid, integer, jsonb, jsonb, uuid, boolean, uuid, jsonb, text, boolean)
  to service_role;

-- ============================================================================
-- 12) إنهاء المباراة (انسحاب/مهلة/إلغاء) مع تسوية اختيارية
-- ============================================================================
create or replace function public.finish_party_match(
  p_user_id uuid,
  p_match_id uuid,
  p_state jsonb,
  p_winner_user_id uuid,
  p_payouts jsonb,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.game_matches%rowtype;
  v_existing public.game_match_moves%rowtype;
  v_player_count integer;
  v_pot bigint;
  v_total bigint := 0;
  v_payout jsonb;
  v_uid uuid;
  v_amount bigint;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'غير مصرح بتنفيذ العملية';
  end if;
  if p_match_id is null or p_idempotency_key is null then
    raise exception 'بيانات الإنهاء غير صالحة';
  end if;

  select * into v_match from public.game_matches where id = p_match_id for update;
  if not found then
    raise exception 'المباراة غير موجودة';
  end if;

  select * into v_existing
  from public.game_match_moves
  where match_id = p_match_id and idempotency_key = p_idempotency_key;
  if found then
    return public.party_match_payload(p_match_id);
  end if;

  if v_match.status not in ('waiting', 'playing') then
    return public.party_match_payload(p_match_id);
  end if;
  if not exists (
    select 1 from public.game_match_players
    where match_id = p_match_id and user_id = p_user_id
  ) then
    raise exception 'أنت لست ضمن هذه المباراة';
  end if;

  insert into public.game_match_moves (match_id, user_id, seq, idempotency_key, state_version, move)
  values (
    p_match_id, p_user_id, v_match.state_version, p_idempotency_key, v_match.state_version,
    jsonb_build_object('type', 'finish', 'reason', coalesce(p_reason, 'forfeit'))
  );

  if not v_match.is_test and p_payouts is not null and jsonb_typeof(p_payouts) = 'array' then
    select count(*) into v_player_count
    from public.game_match_players
    where match_id = p_match_id and status <> 'left';
    v_pot := v_match.entry_fee * greatest(v_player_count, 1);

    for v_payout in select * from jsonb_array_elements(p_payouts) loop
      v_uid := (v_payout ->> 'user_id')::uuid;
      v_amount := coalesce((v_payout ->> 'amount')::bigint, 0);
      if v_amount > 0 then
        if not exists (
          select 1 from public.game_match_players
          where match_id = p_match_id and user_id = v_uid
        ) then
          raise exception 'الدفع لغير مشارك';
        end if;
        perform public.record_wallet_transaction(
          v_uid,
          'win'::public.wallet_tx_type,
          v_amount,
          'gold',
          null,
          'party:' || p_match_id::text || ':payout:' || v_uid::text,
          'game_match',
          p_match_id,
          jsonb_build_object('game_type', v_match.game_type, 'kind', 'payout', 'reason', coalesce(p_reason, 'forfeit')),
          'game-party',
          'party_match_payout',
          null,
          'system',
          null,
          null,
          'normal',
          null
        );
        update public.game_match_players
        set payout = v_amount
        where match_id = p_match_id and user_id = v_uid;
        v_total := v_total + v_amount;
      end if;
    end loop;

    if v_total > v_pot then
      raise exception 'مجموع الدفعات يتجاوز مجموع الرهانات';
    end if;
  end if;

  if coalesce(p_reason, '') in ('forfeit', 'abandoned') then
    update public.game_match_players
    set status = 'forfeited', left_at = now()
    where match_id = p_match_id and user_id = p_user_id and status = 'joined';
  end if;

  update public.game_matches set
    status = case when coalesce(p_reason, '') = 'cancelled' then 'cancelled' else 'completed' end,
    state = coalesce(p_state, state),
    state_version = state_version + 1,
    turn_user_id = null,
    turn_deadline = null,
    winner_id = p_winner_user_id,
    payout_total = payout_total + v_total,
    ended_at = now(),
    metadata = metadata || jsonb_build_object('finish_reason', coalesce(p_reason, 'forfeit'))
  where id = p_match_id;

  return public.party_match_payload(p_match_id);
end;
$$;

revoke all on function public.finish_party_match(uuid, uuid, jsonb, uuid, jsonb, text, text)
  from public, anon, authenticated;
grant execute on function public.finish_party_match(uuid, uuid, jsonb, uuid, jsonb, text, text)
  to service_role;

-- ============================================================================
-- 13) مغادرة غرفة الانتظار (استرداد كامل) أو إلغاء المباراة للمضيف
-- ============================================================================
create or replace function public.leave_party_match(
  p_user_id uuid,
  p_match_id uuid,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.game_matches%rowtype;
  v_player public.game_match_players%rowtype;
  v_remaining integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'غير مصرح بتنفيذ العملية';
  end if;
  if p_match_id is null or p_idempotency_key is null then
    raise exception 'بيانات المغادرة غير صالحة';
  end if;

  select * into v_match from public.game_matches where id = p_match_id for update;
  if not found then
    raise exception 'المباراة غير موجودة';
  end if;
  if v_match.status <> 'waiting' then
    raise exception 'لا يمكن المغادرة بعد بدء المباراة';
  end if;

  select * into v_player
  from public.game_match_players
  where match_id = p_match_id and user_id = p_user_id
  for update;
  if not found then
    return public.party_match_payload(p_match_id);
  end if;

  -- استرداد رهان الدخول (مرة واحدة بمفتاح ثابت).
  if v_match.entry_fee > 0 then
    perform public.record_wallet_transaction(
      p_user_id,
      'win'::public.wallet_tx_type,
      v_match.entry_fee,
      'gold',
      null,
      'party:' || p_match_id::text || ':refund:' || p_user_id::text,
      'game_match',
      p_match_id,
      jsonb_build_object('game_type', v_match.game_type, 'kind', 'refund'),
      'game-party',
      'party_match_refund',
      null,
      'system',
      null,
      null,
      'normal',
      null
    );
  end if;

  delete from public.game_match_players
  where match_id = p_match_id and user_id = p_user_id;

  select count(*) into v_remaining
  from public.game_match_players where match_id = p_match_id;

  if v_remaining = 0 then
    update public.game_matches set
      status = 'cancelled', ended_at = now(), turn_deadline = null
    where id = p_match_id;
  elsif v_match.host_id = p_user_id then
    update public.game_matches set host_id = (
      select user_id from public.game_match_players
      where match_id = p_match_id order by joined_at limit 1
    )
    where id = p_match_id;
  end if;

  return public.party_match_payload(p_match_id);
end;
$$;

revoke all on function public.leave_party_match(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.leave_party_match(uuid, uuid, text) to service_role;

-- ============================================================================
-- 14) قراءة العميل: مباراتي الحالية + المباريات المفتوحة
-- ============================================================================
create or replace function public.get_my_party_match(p_game_type public.game_type)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_match_id uuid;
begin
  if v_user is null then
    raise exception 'يجب تسجيل الدخول';
  end if;

  select m.id into v_match_id
  from public.game_matches m
  join public.game_match_players p on p.match_id = m.id
  where p.user_id = v_user
    and m.game_type = p_game_type
    and m.status in ('waiting', 'playing')
  order by m.created_at desc
  limit 1;

  if v_match_id is null then
    return null;
  end if;
  return public.party_match_payload(v_match_id);
end;
$$;

revoke all on function public.get_my_party_match(public.game_type) from public, anon;
grant execute on function public.get_my_party_match(public.game_type) to authenticated, service_role;

create or replace function public.list_open_party_matches(p_game_type public.game_type)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_result jsonb;
begin
  if v_user is null then
    raise exception 'يجب تسجيل الدخول';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'match_id', m.id,
    'match_code', m.match_code,
    'game_type', m.game_type,
    'bet_amount', m.bet_amount,
    'max_players', m.max_players,
    'players', (
      select count(*) from public.game_match_players p
      where p.match_id = m.id and p.status = 'joined'
    ),
    'host_name', coalesce(u.display_name, u.username),
    'host_avatar', u.avatar_url,
    'created_at', m.created_at
  ) order by m.created_at desc), '[]'::jsonb)
  into v_result
  from public.game_matches m
  join public.users u on u.id = m.host_id
  where m.game_type = p_game_type
    and m.status = 'waiting'
    and m.is_private = false
    and not exists (
      select 1 from public.game_match_players p
      where p.match_id = m.id and p.user_id = v_user
    )
    -- لا تُعرض مباراة مكتملة المقاعد: الانضمام إليها سيرفضه الخادم.
    and (
      select count(*) from public.game_match_players p
      where p.match_id = m.id and p.status = 'joined'
    ) < m.max_players
  limit 20;

  return coalesce(v_result, '[]'::jsonb);
end;
$$;

revoke all on function public.list_open_party_matches(public.game_type) from public, anon;
grant execute on function public.list_open_party_matches(public.game_type) to authenticated, service_role;

-- ============================================================================
-- 15) الإدارة: إحصائيات المباريات (تُدمج في لوحة الألعاب لاحقاً)
-- ============================================================================
create or replace function public.admin_party_game_stats(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
  v_result jsonb;
begin
  if not (public.admin_staff_can(auth.uid(), 'games.view') or public.admin_staff_can(auth.uid(), 'games.manage')) then
    raise exception 'غير مصرح';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'game_type', m.game_type,
    'matches', count(*),
    'completed', count(*) filter (where m.status = 'completed'),
    'wagered', coalesce(sum(m.entry_fee * (select count(*) from public.game_match_players p where p.match_id = m.id and p.status <> 'left')), 0),
    'paid_out', coalesce(sum(m.payout_total), 0)
  ) order by m.game_type), '[]'::jsonb)
  into v_result
  from public.game_matches m
  where m.created_at >= now() - make_interval(days => v_days)
    and m.is_test = false;

  return coalesce(v_result, '[]'::jsonb);
end;
$$;

revoke all on function public.admin_party_game_stats(integer) from public, anon;
grant execute on function public.admin_party_game_stats(integer) to authenticated, service_role;

-- ============================================================================
-- 16) تنظيف المباريات المهجورة (يمنع تجميد رهانات الدخول إلى الأبد)
--   • waiting  أقدم من p_waiting_minutes  → إلغاء مع استرداد كامل لكل منضم.
--   • playing  بلا مهلة/حركة منذ p_playing_minutes → إلغاء مع استرداد كامل.
--   الاسترداد بمفتاح ثابت party:<match>:refund:<user> فلا يتكرر أبداً.
-- ============================================================================
create or replace function public.expire_party_matches(
  p_waiting_minutes integer default 30,
  p_playing_minutes integer default 120
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_wait integer := greatest(5, least(coalesce(p_waiting_minutes, 30), 1440));
  v_play integer := greatest(10, least(coalesce(p_playing_minutes, 120), 10080));
  v_match public.game_matches%rowtype;
  v_player record;
  v_expired integer := 0;
  v_refunded bigint := 0;
begin
  if auth.role() is distinct from 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'غير مصرح بتنظيف المباريات';
  end if;

  for v_match in
    select m.*
    from public.game_matches m
    where (
        m.status = 'waiting'
        and m.created_at < now() - make_interval(mins => v_wait)
      ) or (
        m.status = 'playing'
        and coalesce(m.turn_deadline, m.started_at, m.created_at) < now() - make_interval(mins => v_play)
      )
    order by m.created_at
    limit 200
    for update skip locked
  loop
    if not v_match.is_test and v_match.entry_fee > 0 then
      for v_player in
        select p.user_id from public.game_match_players p
        where p.match_id = v_match.id and p.status = 'joined'
      loop
        perform public.record_wallet_transaction(
          v_player.user_id,
          'win'::public.wallet_tx_type,
          v_match.entry_fee,
          'gold',
          null,
          'party:' || v_match.id::text || ':refund:' || v_player.user_id::text,
          'game_match',
          v_match.id,
          jsonb_build_object('game_type', v_match.game_type, 'match_code', v_match.match_code, 'kind', 'expire'),
          'game-party',
          'party_match_expire',
          null,
          'system',
          null,
          null,
          'normal',
          null
        );
        v_refunded := v_refunded + v_match.entry_fee;
      end loop;
    end if;

    update public.game_matches set
      status = 'expired',
      ended_at = now(),
      turn_deadline = null,
      turn_user_id = null
    where id = v_match.id;

    v_expired := v_expired + 1;
  end loop;

  return jsonb_build_object('expired', v_expired, 'refunded', v_refunded);
end;
$$;

revoke all on function public.expire_party_matches(integer, integer) from public, anon, authenticated;
grant execute on function public.expire_party_matches(integer, integer) to service_role;

-- جدولة كل 10 دقائق إن كان pg_cron متاحاً (الوظيفة آمنة للإعادة).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'wattar-party-expire') then
      perform cron.unschedule('wattar-party-expire');
    end if;
    perform cron.schedule('wattar-party-expire', '*/10 * * * *', 'select public.expire_party_matches();');
  end if;
end;
$$;

commit;
