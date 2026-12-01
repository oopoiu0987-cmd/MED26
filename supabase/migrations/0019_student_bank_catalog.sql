-- MED26 0019 · Stable published bank catalog for the student checklist
create or replace function public.student_bank_catalog()
returns table (
  id uuid,
  title text,
  lesson_id uuid,
  lesson_title text,
  subject_id uuid,
  subject_title text,
  question_count bigint
)
language sql stable security definer set search_path = '' as $$
  select
    b.id,
    b.title,
    l.id as lesson_id,
    l.title as lesson_title,
    s.id as subject_id,
    s.title as subject_title,
    count(q.id)::bigint as question_count
  from public.question_banks b
  join public.lessons l on l.id = b.lesson_id and l.is_published
  join public.subjects s on s.id = l.subject_id and s.is_published
  left join public.questions q on q.bank_id = b.id and q.archived_at is null
  where b.is_published
  group by b.id, b.title, l.id, l.title, s.id, s.title, b.sort_order, l.sort_order, s.sort_order
  order by s.sort_order, s.title, l.sort_order, l.title, b.sort_order, b.title;
$$;

revoke all on function public.student_bank_catalog() from public;
grant execute on function public.student_bank_catalog() to anon, authenticated;
