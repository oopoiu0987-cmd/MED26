-- MED26 0033 · Learning audit: additive, no history/content/progress is deleted.
begin;

-- The original checklist insert omitted user_id, although the column had no default.
-- Keep the write grant INSERT/DELETE only; the repaired UI uses ON CONFLICT DO NOTHING.
alter table public.student_bank_tasks alter column user_id set default auth.uid();

-- A deterministic tie-breaker is necessary when the catalog spans multiple ranges.
create or replace function public.student_bank_catalog()
returns table(id uuid,title text,lesson_id uuid,lesson_title text,subject_id uuid,subject_title text,question_count bigint)
language sql stable security definer set search_path = '' as $$
  select b.id,b.title,l.id,l.title,s.id,s.title,count(q.id)::bigint
  from public.question_banks b
  join public.lessons l on l.id=b.lesson_id and l.is_published
  join public.subjects s on s.id=l.subject_id and s.is_published
  left join public.questions q on q.bank_id=b.id and q.archived_at is null
  where b.is_published
  group by b.id,b.title,l.id,l.title,s.id,s.title,b.sort_order,l.sort_order,s.sort_order
  order by s.sort_order,s.title,s.id,l.sort_order,l.title,l.id,b.sort_order,b.title,b.id;
$$;

-- Filter BEFORE the 200-row limit. Previously a full due queue hid saved/difficult
-- groups entirely, and their first 200 rows could never be traversed on reload.
-- UUID keyset pagination is stable when reviewed questions leave the selected group.
create function public.review_queue_for_filter(p_filter text, p_after uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in required' using errcode = '42501'; end if;
  if p_filter is null or p_filter not in ('due','wrong','saved','difficult') then
    raise exception 'invalid review filter' using errcode = '22023';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from (
    select q.id,q.bank_id,q.position,q.body,q.choices,
      coalesce(not p.is_correct,false) wrong,
      b.question_id is not null saved,coalesce(r.difficult,false) difficult,
      coalesce(r.due_at <= now(),not p.is_correct,false) due
    from public.questions q
    left join public.progress p on p.question_id=q.id and p.user_id=auth.uid()
    left join public.bookmarks b on b.question_id=q.id and b.user_id=auth.uid()
    left join public.question_reviews r on r.question_id=q.id and r.user_id=auth.uid()
    where public.answer_available(q.id) and (p_after is null or q.id > p_after)
      and case p_filter
        when 'due' then coalesce(r.due_at <= now(),not p.is_correct,false)
        when 'wrong' then coalesce(not p.is_correct,false)
        when 'saved' then b.question_id is not null
        when 'difficult' then coalesce(r.difficult,false)
      end
    order by q.id limit 200
  ) x),'[]'::jsonb);
end $$;
revoke all on function public.review_queue_for_filter(text,uuid) from public,anon;
grant execute on function public.review_queue_for_filter(text,uuid) to authenticated;

-- Preserve the legacy API and its priority ordering, but never offer an answer
-- that check_answer will refuse due to an active exam (anti-cheating stays intact).
create or replace function public.review_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in required' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x)) from (
    select q.id,q.bank_id,q.position,q.body,q.choices,coalesce(not p.is_correct,false) wrong,
      b.question_id is not null saved,coalesce(r.difficult,false) difficult,
      coalesce(r.due_at<=now(),not p.is_correct,false) due
    from public.questions q
    left join public.progress p on p.question_id=q.id and p.user_id=auth.uid()
    left join public.bookmarks b on b.question_id=q.id and b.user_id=auth.uid()
    left join public.question_reviews r on r.question_id=q.id and r.user_id=auth.uid()
    where public.answer_available(q.id) and (p.is_correct=false or b.question_id is not null or r.difficult or r.due_at<=now())
    order by case when coalesce(r.due_at<=now(),not p.is_correct,false) then 0 when not p.is_correct then 1 when r.difficult then 2 else 3 end,
      coalesce(r.due_at,p.answered_at,b.created_at),q.id limit 200
  ) x),'[]'::jsonb);
end $$;

notify pgrst, 'reload schema';
commit;
