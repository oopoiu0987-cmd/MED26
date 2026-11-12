-- MED26 · 0001 · core schema
-- Run in the Supabase SQL Editor (as the postgres role) or via the Supabase CLI.

create type public.user_role as enum ('owner', 'admin', 'student');

-- One row per auth user. Role is never taken from client metadata.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  role public.user_role not null default 'student',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Exactly one owner account can exist.
create unique index profiles_single_owner on public.profiles ((role)) where role = 'owner';

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  description text,
  sort_order integer not null default 0,
  is_published boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  sort_order integer not null default 0,
  is_published boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lessons_subject_idx on public.lessons (subject_id, sort_order);

create table public.question_banks (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text,
  source_type text not null default 'manual' check (source_type in ('manual', 'pdf', 'json')),
  pdf_path text unique,
  sort_order integer not null default 0,
  is_published boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index question_banks_lesson_idx on public.question_banks (lesson_id, sort_order);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  bank_id uuid not null references public.question_banks (id) on delete cascade,
  position integer not null default 0,
  body text not null check (char_length(body) between 1 and 5000),
  choices jsonb not null check (
    jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) between 2 and 10
  ),
  correct_index integer not null check (correct_index >= 0),
  explanation text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (correct_index < jsonb_array_length(choices))
);
create index questions_bank_idx on public.questions (bank_id, position);

-- Per-user, per-question answer record.
create table public.progress (
  user_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  selected_index integer not null check (selected_index >= 0),
  is_correct boolean not null,
  answered_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

create table public.bookmarks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  bank_id uuid not null references public.question_banks (id) on delete cascade,
  mode text not null check (mode in ('study', 'exam', 'review', 'deep_dive')),
  score integer not null check (score >= 0),
  total integer not null check (total >= 0),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  check (score <= total)
);
create index quiz_attempts_user_idx on public.quiz_attempts (user_id, started_at desc);

-- updated_at maintenance
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger subjects_set_updated_at before update on public.subjects
  for each row execute function public.set_updated_at();
create trigger lessons_set_updated_at before update on public.lessons
  for each row execute function public.set_updated_at();
create trigger question_banks_set_updated_at before update on public.question_banks
  for each row execute function public.set_updated_at();
create trigger questions_set_updated_at before update on public.questions
  for each row execute function public.set_updated_at();

-- Create a student profile for every new auth user (always role 'student').
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
