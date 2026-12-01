-- إصلاح عطل في anonymize_my_account: الجدول rooms لا يملك عمودي password/livekit_token
-- (العمود الفعلي هو has_password). يُعاد إنشاء الدالة من تعريفها الحالي مع استبدال
-- ذلك المقطع فقط، فلا يتغيّر أي نص أو منطق آخر.
begin;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

do $do$
declare
  v_def text;
begin
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'anonymize_my_account'
  limit 1;

  if v_def is null then
    raise exception 'anonymize_my_account غير موجودة';
  end if;

  v_def := replace(
    v_def,
    'password = NULL, livekit_token = NULL,',
    'has_password = false,'
  );

  execute v_def;
end $do$;

commit;
