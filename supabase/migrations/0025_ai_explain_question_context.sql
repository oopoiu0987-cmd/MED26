-- MED26: authenticated-only question context for the AI explanation Edge Function.
create or replace function public.get_ai_question_context(p_question uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'unauthorized' using errcode='42501'; end if;
 select jsonb_build_object('id',q.id,'body',q.body,'choices',q.choices,'correct_index',q.correct_index,'explanation',coalesce(q.explanation,'')) into result
 from public.questions q
 join public.question_banks b on b.id=q.bank_id and b.is_published
 join public.lessons l on l.id=b.lesson_id and l.is_published
 join public.subjects s on s.id=l.subject_id and s.is_published
 where q.id=p_question and q.archived_at is null;
 if result is null then raise exception 'question unavailable' using errcode='42501'; end if;
 return result;
end $$;
revoke all on function public.get_ai_question_context(uuid) from public, anon;
grant execute on function public.get_ai_question_context(uuid) to authenticated;
