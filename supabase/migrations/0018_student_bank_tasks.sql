-- MED26 0018 · Durable student checklist state for published question banks
create table if not exists public.student_bank_tasks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  bank_id uuid not null references public.question_banks(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, bank_id)
);

create index if not exists student_bank_tasks_bank_idx on public.student_bank_tasks(bank_id);
revoke all on public.student_bank_tasks from anon, authenticated;
grant select, insert, delete on public.student_bank_tasks to authenticated;
alter table public.student_bank_tasks enable row level security;
create policy student_bank_tasks_own on public.student_bank_tasks for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_bank_visible(bank_id));
