-- MED26 · 0002 · Row Level Security and role helpers
-- Roles: guest (anon) · student (authenticated) · admin · owner.
-- Privilege escalation is blocked three ways: no client write path to profiles.role,
-- column-level grants, and set_user_role() which only the owner can call.

-- ---------- Helper functions ----------
create or replace function public.current_app_role()
returns public.user_role language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_app_role() in ('owner', 'admin'), false);
$$;

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_app_role() = 'owner', false);
$$;

-- A bank is visible only when the bank, its lesson and its subject are all published.
create or replace function public.is_bank_visible(bank uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.question_banks b
    join public.lessons l on l.id = b.lesson_id
    join public.subjects s on s.id = l.subject_id
    where b.id = bank and b.is_published and l.is_published and s.is_published
  );
$$;

-- The only path that changes a role. Owner-only; the owner's own role cannot change,
-- and ownership cannot be granted here (it is set once, directly in SQL).
create or replace function public.set_user_role(target_user uuid, new_role public.user_role)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then
    raise exception 'only the owner can change roles' using errcode = '42501';
  end if;
  if new_role = 'owner' then
    raise exception 'ownership cannot be transferred through this function' using errcode = '42501';
  end if;
  if target_user = auth.uid() then
    raise exception 'the owner cannot change their own role' using errcode = '42501';
  end if;
  update public.profiles set role = new_role where id = target_user and role <> 'owner';
end $$;

revoke execute on function public.current_app_role() from public;
revoke execute on function public.is_staff() from public;
revoke execute on function public.is_owner() from public;
revoke execute on function public.is_bank_visible(uuid) from public;
revoke execute on function public.set_user_role(uuid, public.user_role) from public;
grant execute on function public.is_staff() to anon, authenticated;
grant execute on function public.is_owner() to anon, authenticated;
grant execute on function public.is_bank_visible(uuid) to anon, authenticated;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.set_user_role(uuid, public.user_role) to authenticated;

-- ---------- Enable RLS everywhere ----------
alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.lessons enable row level security;
alter table public.question_banks enable row level security;
alter table public.questions enable row level security;
alter table public.progress enable row level security;
alter table public.bookmarks enable row level security;
alter table public.quiz_attempts enable row level security;

-- ---------- Grants (defense in depth on top of RLS) ----------
revoke all on all tables in schema public from anon, authenticated;

grant select on public.subjects, public.lessons, public.question_banks, public.questions to anon, authenticated;
grant insert, update, delete on public.subjects, public.lessons, public.question_banks, public.questions to authenticated;

grant select on public.profiles to authenticated;
-- Users can edit only their display fields. role is deliberately absent.
grant update (full_name, avatar_url) on public.profiles to authenticated;

grant select, insert, update, delete on public.progress, public.bookmarks, public.quiz_attempts to authenticated;

-- ---------- profiles ----------
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_staff());

create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No insert/delete policies: profiles are created by handle_new_user() only.

-- ---------- Content: published reads for guests and students; staff manage everything ----------
create policy subjects_read on public.subjects for select to anon, authenticated
  using (is_published or public.is_staff());
create policy subjects_staff_write on public.subjects for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy lessons_read on public.lessons for select to anon, authenticated
  using (
    public.is_staff()
    or (is_published and exists (
      select 1 from public.subjects s where s.id = subject_id and s.is_published
    ))
  );
create policy lessons_staff_write on public.lessons for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy question_banks_read on public.question_banks for select to anon, authenticated
  using (public.is_staff() or public.is_bank_visible(id));
create policy question_banks_staff_write on public.question_banks for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy questions_read on public.questions for select to anon, authenticated
  using (public.is_staff() or public.is_bank_visible(bank_id));
create policy questions_staff_write on public.questions for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- ---------- Personal data: each signed-in user sees and changes only their own rows ----------
-- Each write must also reference content the user can currently see.
create policy progress_own on public.progress for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.questions q where q.id = question_id)
  );

create policy bookmarks_own on public.bookmarks for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.questions q where q.id = question_id)
  );

create policy quiz_attempts_own on public.quiz_attempts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.is_bank_visible(bank_id)
  );
