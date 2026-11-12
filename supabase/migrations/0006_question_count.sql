-- MED26 · 0006 · Count questions without table-wide SELECT.
-- Apply after 0005, before deploying the client that selects question_count.
-- PostgREST exposes this function as a computed field on question_banks.
-- SECURITY INVOKER preserves question RLS; count(id) uses only permitted columns.
create or replace function public.question_count(bank public.question_banks)
returns bigint language sql stable security invoker set search_path = '' as $$
  select count(q.id) from public.questions q where q.bank_id = bank.id;
$$;

revoke execute on function public.question_count(public.question_banks) from public;
grant execute on function public.question_count(public.question_banks) to anon, authenticated;

notify pgrst, 'reload schema';
