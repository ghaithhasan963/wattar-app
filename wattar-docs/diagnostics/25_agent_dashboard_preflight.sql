-- ============================================================================
-- Wattar — فحص تمهيدي لصفحة لوحة الوكيل (/agent) في wattar-admin
-- ----------------------------------------------------------------------------
-- النوع: READ ONLY — لا يكتب ولا يعدّل ولا يحذف أي شيء.
-- الاستخدام: Supabase → SQL Editor → الصق الملف كاملاً → Run → أرسل الناتج.
-- الغرض: صفحة لوحة الوكيل تعطي «تعذر تحميل لوحة الوكيل.» — هذا الفحص يحدد
--        بالضبط أي دالة/جدول/عمود/سياسة مفقود من قاعدة الإنتاج.
-- القاعدة: كل قائمة missing_* يجب أن تكون [] (فارغة). أي عنصر ظاهر هو العلة.
-- ----------------------------------------------------------------------------
-- إن ظهرت نواقص، الترتيب الآمن لإعادة التطبيق (كلها idempotent):
--   1) patch_agent_hierarchy_m5.sql        (جداول المحافظ والوكالات + دوال الوكيل)
--   2) patch_agent_dashboard_access.sql    (سياسات RLS لقراءة الشحن/السحب/الوكلاء)
--   3) patch_m7_rbac_gates.sql             (بوابات الصلاحيات فوق m5)
-- ============================================================================

SELECT jsonb_pretty(jsonb_build_object(
  'checked_at', now(),
  'server_version', current_setting('server_version'),

  -- 1) دوال RPC التي تستدعيها لوحة الوكيل — يجب أن تكون missing_rpc_functions []
  'missing_rpc_functions',
    COALESCE((
      SELECT jsonb_agg(f)
      FROM unnest(ARRAY[
        'public.get_my_agent_wallet()',
        'public.get_my_agency_dashboard()',
        'public.list_my_agent_customers(integer,integer)',
        'public.list_my_agent_ledger(integer,integer)',
        'public.list_my_funding_requests()',
        'public.request_my_funding(numeric,text,text)',
        'public.cancel_my_funding_request(uuid)',
        'public.get_my_agent_report(integer)',
        'public.wattar_current_agent_id()',
        'public.wattar_agent_can_review_deposits()',
        'public.wattar_agent_can_review_withdrawals()',
        'public.wattar_can_read_agent_deposit_proof(text)',
        'public.is_admin()'
      ]) AS f
      WHERE to_regprocedure(f) IS NULL
    ), '[]'::jsonb),

  -- 2) جداول يعتمد عليها الداشبورد — يجب أن تكون missing_tables []
  'missing_tables',
    COALESCE((
      SELECT jsonb_agg(t)
      FROM unnest(ARRAY[
        'agents', 'agencies', 'agent_wallet_ledger',
        'agency_wallet_ledger', 'agent_funding_requests',
        'deposits', 'diamond_withdrawals'
      ]) AS t
      WHERE to_regclass('public.' || t) IS NULL
    ), '[]'::jsonb),

  -- 3) أعمدة تقرأها الصفحة مباشرة أو عبر الدوال — يجب أن تكون missing_columns []
  'missing_columns',
    COALESCE((
      SELECT jsonb_agg(c || '.' || col)
      FROM (
        SELECT 'agents' AS c, col FROM unnest(ARRAY[
          'user_id','status','wallet_usd','coin_inventory','commission_rate',
          'credit_limit_usd','daily_deposit_limit_usd','daily_withdrawal_limit_usd',
          'min_operation_usd','max_operation_usd','exchange_rate_usd_to_gold',
          'can_approve_deposits','can_approve_withdrawals',
          'wallet_frozen_at','wallet_frozen_reason','total_users','max_users',
          'agency_id'
        ]) AS col
        UNION ALL
        SELECT 'deposits', col FROM unnest(ARRAY[
          'agent_id','user_id','amount_usd','amount_gold','method','external_ref',
          'proof_url','sender_phone','status','created_at','approved_at','fee_usd'
        ]) AS col
        UNION ALL
        SELECT 'diamond_withdrawals', col FROM unnest(ARRAY[
          'agent_id','user_id','amount_usd','amount_diamond','net_usd','fee_usd',
          'method','payout_details','status','created_at','paid_at','external_ref'
        ]) AS col
        UNION ALL
        SELECT 'users', col FROM unnest(ARRAY['role','status','agent_id']) AS col
        UNION ALL
        SELECT 'agencies', col FROM unnest(ARRAY[
          'name','status','commission_rate','wallet_usd','agent_commission_rate',
          'daily_deposit_limit_usd','daily_withdrawal_limit_usd','max_agents',
          'wallet_frozen_at','wallet_frozen_reason'
        ]) AS col
      ) AS cols
      WHERE to_regclass('public.' || cols.c) IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM information_schema.columns ic
          WHERE ic.table_schema = 'public'
            AND ic.table_name = cols.c
            AND ic.column_name = cols.col
        )
    ), '[]'::jsonb),

  -- 4) سياسات RLS للقراءة المباشرة — يجب أن تكون missing_rls_policies []
  'missing_rls_policies',
    COALESCE((
      SELECT jsonb_agg(t.tab || ':' || t.pol)
      FROM (VALUES
        ('agents', 'agents_agent_self_select'),
        ('deposits', 'deposits_agent_assigned_select'),
        ('diamond_withdrawals', 'diamond_withdrawals_select')
      ) AS t(tab, pol)
      WHERE to_regclass('public.' || t.tab) IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM pg_policies pp
          WHERE pp.schemaname = 'public'
            AND pp.tablename = t.tab
            AND pp.policyname = t.pol
        )
    ), '[]'::jsonb),

  -- 5) صلاحيات EXECUTE للمصادقين على دوال الداشبورد — يجب أن تكون []
  'missing_execute_grants',
    COALESCE((
      SELECT jsonb_agg(f)
      FROM unnest(ARRAY[
        'public.get_my_agent_wallet()',
        'public.get_my_agency_dashboard()',
        'public.list_my_agent_customers(integer,integer)',
        'public.list_my_agent_ledger(integer,integer)',
        'public.list_my_funding_requests()',
        'public.request_my_funding(numeric,text,text)',
        'public.cancel_my_funding_request(uuid)',
        'public.get_my_agent_report(integer)',
        'public.wattar_current_agent_id()'
      ]) AS f
      WHERE to_regprocedure(f) IS NOT NULL
        AND NOT has_function_privilege('authenticated', f, 'EXECUTE')
    ), '[]'::jsonb),

  -- 6) تلميح جاهزية: هل يوجد وكيل نشط مرتبط بهذا الفحص؟ (auth.uid() هنا NULL — متوقع)
  'auth_context_note',
    'هذا الفحص يعمل خارج جلسة مستخدم؛ auth.uid() = ' || coalesce(auth.uid()::text, 'NULL') ||
    ' — طبيعي. اختبار الجلسة الحقيقي يتم من صفحة اللوحة نفسها.'
));
