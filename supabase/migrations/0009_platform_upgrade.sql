-- MED26 · 0009 · Coordinated learning platform upgrade (after 0008, apply once).
-- Additive: no existing users/content/progress/migrations are removed or reset.
begin;

alter table public.questions add column archived_at timestamptz;
grant select (archived_at) on public.questions to anon, authenticated;
create index questions_active_bank_idx on public.questions(bank_id, position) where archived_at is null;
create policy questions_not_archived on public.questions as restrictive for select to anon, authenticated
 using (archived_at is null or public.is_staff());

create function public.question_available(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.questions q where q.id=p_id and q.archived_at is null and public.is_bank_visible(q.bank_id));
$$;
create function public.answer_available(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select public.question_available(p_id) and not exists(
  select 1 from public.quiz_attempts a where a.user_id=auth.uid() and a.status='in_progress' and p_id=any(a.question_ids));
$$;

-- Media metadata is separate from answer columns. Explanation assets are gated like answers.
create table public.question_media (
 id uuid primary key default gen_random_uuid(),
 question_id uuid not null references public.questions(id) on delete cascade,
 kind text not null check(kind in ('question','explanation')),
 path text not null unique,
 alt text not null check(char_length(btrim(alt)) between 1 and 500),
 category text not null check(category in ('Histology','Anatomy','Pathology','Radiology','ECG','Clinical photograph','Medical graph')),
 verified_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 check(path like question_id::text || '/%')
);
alter table public.question_media enable row level security;
grant select,insert,update,delete on public.question_media to authenticated;
grant select on public.question_media to anon;
create function public.media_visible(p_question uuid,p_kind text) returns boolean
language sql stable security definer set search_path='' as $$
 select public.is_staff() or (public.question_available(p_question) and
  (p_kind='question' or (auth.uid() is not null and public.answer_available(p_question))));
$$;
create policy media_read on public.question_media for select to anon,authenticated using(public.media_visible(question_id,kind));
create policy media_staff on public.question_media for all to authenticated using(public.is_staff())
 with check(public.is_staff() and verified_by=auth.uid());
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('question-images','question-images',false,8388608,array['image/jpeg','image/png','image/webp']);
create policy images_read on storage.objects for select to anon,authenticated using(
 bucket_id='question-images' and (public.is_staff() or exists(select 1 from public.question_media m
 where m.path=storage.objects.name and public.media_visible(m.question_id,m.kind))));
create policy images_insert on storage.objects for insert to authenticated with check(
 bucket_id='question-images' and public.is_staff() and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$');
create policy images_delete on storage.objects for delete to authenticated using(bucket_id='question-images' and public.is_staff());

create table public.question_details (
 question_id uuid primary key references public.questions(id) on delete cascade,
 option_rationales jsonb not null default '[]' check(jsonb_typeof(option_rationales)='array' and jsonb_array_length(option_rationales)<=10 and octet_length(option_rationales::text)<=12000),
 high_yield text not null default '' check(char_length(high_yield)<=3000),
 updated_at timestamptz not null default now()
);

create function public.valid_option_rationales(p_value jsonb) returns boolean language sql immutable set search_path='' as $$
 select jsonb_typeof(p_value)='array' and not exists(select 1 from jsonb_array_elements(p_value) x
 where jsonb_typeof(x)<>'string' or char_length(x#>>'{}')>1000);
$$;
revoke all on function public.valid_option_rationales(jsonb) from public,anon;
grant execute on function public.valid_option_rationales(jsonb) to authenticated;
alter table public.question_details add constraint valid_option_rationales check(public.valid_option_rationales(option_rationales));

alter table public.question_details enable row level security;
grant select,insert,update,delete on public.question_details to authenticated;
grant select on public.question_details to anon;
create policy details_read on public.question_details for select to anon,authenticated using(public.media_visible(question_id,'explanation'));
create policy details_staff on public.question_details for all to authenticated using(public.is_staff()) with check(public.is_staff());

-- User-specific review state. Grades update intervals only through the server.
create table public.question_reviews (
 user_id uuid not null references public.profiles(id) on delete cascade,
 question_id uuid not null references public.questions(id) on delete cascade,
 difficult boolean not null default false,
 repetitions integer not null default 0,
 interval_days integer not null default 0,
 due_at timestamptz not null default now(),
 primary key(user_id,question_id)
);
alter table public.question_reviews enable row level security;
grant select on public.question_reviews to authenticated;
create policy question_reviews_own on public.question_reviews for select to authenticated using(user_id=auth.uid() and public.question_available(question_id));
create function public.mark_difficult(p_question uuid,p_value boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.question_available(p_question) then raise exception 'question unavailable' using errcode='42501'; end if;
 insert into public.question_reviews(user_id,question_id,difficult) values(auth.uid(),p_question,p_value)
 on conflict(user_id,question_id) do update set difficult=excluded.difficult;
end $$;
create table public.learning_events (
 id bigint generated always as identity primary key,
 user_id uuid not null references public.profiles(id) on delete cascade,
 question_id uuid not null references public.questions(id) on delete cascade,
 is_correct boolean not null,
 occurred_at timestamptz not null default now()
);
create index learning_events_user_time on public.learning_events(user_id,occurred_at desc);
alter table public.learning_events enable row level security;
grant select on public.learning_events to authenticated;
create policy learning_events_own on public.learning_events for select to authenticated using(user_id=auth.uid());
-- No invented history: older activity remains available from progress snapshots.
create function public.record_learning_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.learning_events(user_id,question_id,is_correct) values(new.user_id,new.question_id,new.is_correct);
 insert into public.question_reviews(user_id,question_id,repetitions,interval_days,due_at)
 values(new.user_id,new.question_id,case when new.is_correct then 1 else 0 end,case when new.is_correct then 1 else 0 end,
 now()+case when new.is_correct then interval '1 day' else interval '10 minutes' end)
 on conflict(user_id,question_id) do update set
 repetitions=case when new.is_correct then public.question_reviews.repetitions+1 else 0 end,
 interval_days=case when new.is_correct then least(60,greatest(1,public.question_reviews.interval_days*2)) else 0 end,
 due_at=now()+case when new.is_correct then make_interval(days=>least(60,greatest(1,public.question_reviews.interval_days*2))) else interval '10 minutes' end;
 return new;
end $$;
create trigger progress_learning_event after insert or update on public.progress for each row execute function public.record_learning_event();

create table public.flashcard_decks (
 id uuid primary key default gen_random_uuid(), lesson_id uuid not null references public.lessons(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 1 and 200), is_published boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.flashcards (
 id uuid primary key default gen_random_uuid(),deck_id uuid not null references public.flashcard_decks(id) on delete cascade,
 front text not null check(char_length(btrim(front)) between 1 and 3000),
 back text not null check(char_length(btrim(back)) between 1 and 5000), position integer not null default 0
);
create table public.flashcard_reviews (
 user_id uuid not null references public.profiles(id) on delete cascade,card_id uuid not null references public.flashcards(id) on delete cascade,
 repetitions integer not null default 0,interval_days integer not null default 0,
 due_at timestamptz not null default now(),reviewed_at timestamptz not null default now(),primary key(user_id,card_id)
);
create function public.deck_visible(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.flashcard_decks d join public.lessons l on l.id=d.lesson_id join public.subjects s on s.id=l.subject_id
 where d.id=p_id and d.is_published and l.is_published and s.is_published);
$$;
alter table public.flashcard_decks enable row level security;
alter table public.flashcards enable row level security;
alter table public.flashcard_reviews enable row level security;
grant select on public.flashcard_decks,public.flashcards to anon,authenticated;
grant insert,update,delete on public.flashcard_decks,public.flashcards to authenticated;
grant select on public.flashcard_reviews to authenticated;
create policy decks_read on public.flashcard_decks for select to anon,authenticated using(public.is_staff() or public.deck_visible(id));
create policy decks_staff on public.flashcard_decks for all to authenticated using(public.is_staff()) with check(public.is_staff());
create policy cards_read on public.flashcards for select to anon,authenticated using(public.is_staff() or public.deck_visible(deck_id));
create policy cards_staff on public.flashcards for all to authenticated using(public.is_staff()) with check(public.is_staff());
create policy card_reviews_own on public.flashcard_reviews for select to authenticated using(user_id=auth.uid());
create function public.review_flashcard(p_card uuid,p_grade integer) returns void language plpgsql security definer set search_path='' as $$
declare r public.flashcard_reviews; n integer;
begin
 if auth.uid() is null or not exists(select 1 from public.flashcards c where c.id=p_card and public.deck_visible(c.deck_id)) then raise exception 'card unavailable' using errcode='42501'; end if;
 if p_grade is null or p_grade not between 0 and 3 then raise exception 'invalid grade'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||p_card::text,0));
 select * into r from public.flashcard_reviews where user_id=auth.uid() and card_id=p_card for update;
 if r.reviewed_at>now()-interval '5 seconds' then raise exception 'review already saved'; end if;
 n:=case p_grade when 0 then 0 when 1 then 1 when 2 then least(60,greatest(1,coalesce(r.interval_days,0)*2)) else least(90,greatest(3,coalesce(r.interval_days,0)*3)) end;
 insert into public.flashcard_reviews(user_id,card_id,repetitions,interval_days,due_at) values(auth.uid(),p_card,
 case when p_grade=0 then 0 else coalesce(r.repetitions,0)+1 end,n,now()+case when n=0 then interval '10 minutes' else make_interval(days=>n) end)
 on conflict(user_id,card_id) do update set repetitions=excluded.repetitions,interval_days=excluded.interval_days,due_at=excluded.due_at,reviewed_at=now();
end $$;

create table public.question_reports (
 id uuid primary key default gen_random_uuid(),user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 question_id uuid not null references public.questions(id) on delete cascade,
 message text not null check(char_length(btrim(message)) between 5 and 2000),
 status text not null default 'open' check(status in ('open','in_review','resolved','dismissed')),
 resolution text not null default '' check(char_length(resolution)<=2000),
 resolved_by uuid references public.profiles(id),created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create unique index reports_one_open_per_question on public.question_reports(user_id,question_id) where status in ('open','in_review');
create index reports_status_time on public.question_reports(status,created_at desc);
alter table public.question_reports enable row level security;
grant select,insert on public.question_reports to authenticated;
grant update(status,resolution,resolved_by) on public.question_reports to authenticated;
create policy reports_read on public.question_reports for select to authenticated using(user_id=auth.uid() or public.is_staff());
create policy reports_insert on public.question_reports for insert to authenticated with check(user_id=auth.uid() and status='open' and resolution='' and resolved_by is null and public.question_available(question_id));
create policy reports_update on public.question_reports for update to authenticated using(public.is_staff()) with check(public.is_staff() and resolved_by=auth.uid());

create function public.guard_question_report() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'sign in required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':reports',0));
 if (select count(*) from public.question_reports where user_id=auth.uid() and created_at>now()-interval '1 day')>=20 then raise exception 'daily report limit'; end if;
 new.created_at:=now();new.updated_at:=now();
 return new;
end $$;
revoke all on function public.guard_question_report() from public,anon,authenticated;
create trigger guard_question_report before insert on public.question_reports for each row execute function public.guard_question_report();

create trigger reports_updated before update on public.question_reports for each row execute function public.set_updated_at();

create table public.activity_log (
 id bigint generated always as identity primary key, actor_id uuid references public.profiles(id) on delete set null,
 action text not null,entity text not null,entity_id uuid,created_at timestamptz not null default now()
);
alter table public.activity_log enable row level security;
grant select on public.activity_log to authenticated;
create policy activity_staff on public.activity_log for select to authenticated using(public.is_staff());
create function public.audit_content() returns trigger language plpgsql security definer set search_path='' as $$
declare oldj jsonb; newj jsonb; v_action text;
begin
 oldj:=case when TG_OP<>'INSERT' then to_jsonb(old) end;
 newj:=case when TG_OP<>'DELETE' then to_jsonb(new) end;
 v_action:=lower(TG_OP);
 if TG_OP='UPDATE' and newj->'is_published' is distinct from oldj->'is_published' then v_action:=case when (newj->>'is_published')::boolean then 'publish' else 'unpublish' end; end if;
 if TG_OP='UPDATE' and newj->'archived_at' is distinct from oldj->'archived_at' then v_action:=case when newj->>'archived_at' is null then 'restore' else 'archive' end; end if;
 insert into public.activity_log(actor_id,action,entity,entity_id) values(auth.uid(),v_action,TG_TABLE_NAME,coalesce((newj->>'id')::uuid,(oldj->>'id')::uuid,(newj->>'question_id')::uuid,(oldj->>'question_id')::uuid));
 return coalesce(new,old);
end $$;
do $$ declare t text; begin foreach t in array array['subjects','lessons','question_banks','questions','question_media','question_details','flashcard_decks','flashcards','question_reports'] loop
 execute format('create trigger content_audit after insert or update or delete on public.%I for each row execute function public.audit_content()',t);
end loop; end $$;
-- Do not broaden profile visibility: only owners need the student directory.
drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using(id=auth.uid() or public.is_owner());
create function public.audit_role() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.role is distinct from new.role then insert into public.activity_log(actor_id,action,entity,entity_id) values(auth.uid(),'role:'||new.role::text,'profiles',new.id); end if;
 return new;
end $$;
create trigger role_audit after update of role on public.profiles for each row execute function public.audit_role();
create function public.archive_questions(p_ids uuid[],p_archive boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_staff() then raise exception 'staff required' using errcode='42501'; end if;
 if p_archive is null or coalesce(cardinality(p_ids),0) not between 1 and 1000 then raise exception 'invalid selection'; end if;
 if exists(select 1 from public.quiz_attempts a where a.status='in_progress' and a.question_ids && p_ids) then raise exception 'questions are used by an open exam'; end if;
 update public.questions set archived_at=case when p_archive then now() else null end where id=any(p_ids);
end $$;

create function public.staff_overview() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_staff() then raise exception 'staff required' using errcode='42501'; end if;
 return jsonb_build_object('subjects',(select count(*) from public.subjects),'lessons',(select count(*) from public.lessons),
 'banks',(select count(*) from public.question_banks),'published',(select count(*) from public.question_banks where is_published),
 'questions',(select count(*) from public.questions where archived_at is null),'reports',(select count(*) from public.question_reports where status in ('open','in_review')));
end $$;

create function public.student_dashboard(p_timezone text default 'Asia/Riyadh') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_result jsonb;
begin
 if v_uid is null then raise exception 'sign in required' using errcode='42501'; end if;
 if not exists(select 1 from pg_timezone_names where name=p_timezone) then raise exception 'invalid timezone'; end if;
 with visible as (
  select q.id,q.bank_id,b.title bank_title,l.id lesson_id,l.title lesson_title,s.id subject_id,s.title subject_title
  from public.questions q join public.question_banks b on b.id=q.bank_id join public.lessons l on l.id=b.lesson_id join public.subjects s on s.id=l.subject_id
  where q.archived_at is null and b.is_published and l.is_published and s.is_published
 ), p as (select p.*,v.* from public.progress p join visible v on v.id=p.question_id where p.user_id=v_uid),
 topics as (select v.subject_id,v.subject_title,v.lesson_id,v.lesson_title,count(*) total,count(p.question_id) answered,
 count(*) filter(where p.is_correct) correct from visible v left join public.progress p on p.question_id=v.id and p.user_id=v_uid
 group by v.subject_id,v.subject_title,v.lesson_id,v.lesson_title),
 days as (select (e.occurred_at at time zone p_timezone)::date as day,count(*) answered,count(*) filter(where e.is_correct) correct
 from public.learning_events e join visible v on v.id=e.question_id where e.user_id=v_uid and (e.occurred_at at time zone p_timezone)::date >= (now() at time zone p_timezone)::date-6 group by 1),
 active_days as (select distinct (occurred_at at time zone p_timezone)::date as day from public.learning_events where user_id=v_uid
 union select distinct (answered_at at time zone p_timezone)::date from public.progress where user_id=v_uid),
 anchor as (select max(day) as day from active_days where day>=(now() at time zone p_timezone)::date-1),
 streak as (select d.day,row_number() over(order by d.day desc)-1 n,a.day anchor from active_days d cross join anchor a where d.day<=a.day)
 select jsonb_build_object(
 'answered',(select count(*) from p),'correct',(select count(*) from p where is_correct),
 'topics',coalesce((select jsonb_agg(to_jsonb(t) order by t.subject_title,t.lesson_title) from topics t),'[]'),
 'weekly',coalesce((select jsonb_agg(to_jsonb(d) order by day) from days d),'[]'),
 'streak',(select count(*) from streak where day=anchor-n::integer),
 'recent',coalesce((select jsonb_agg(to_jsonb(x)) from (select p.question_id,p.bank_id,p.bank_title,q.body,p.is_correct,p.answered_at from p join public.questions q on q.id=p.question_id order by answered_at desc limit 5) x),'[]'),
 'continue',coalesce((select jsonb_build_object('bank_id',bank_id,'bank_title',bank_title) from p order by answered_at desc limit 1),'null'),
 'due',(select count(*) from visible v left join public.question_reviews r on r.question_id=v.id and r.user_id=v_uid left join public.progress p on p.question_id=v.id and p.user_id=v_uid where r.due_at<=now() or (r.question_id is null and not p.is_correct))
 ) into v_result;
 return v_result;
end $$;

create or replace function public.check_answer(p_question_id uuid, p_selected integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q record;
  v_correct boolean;
begin
  select id, bank_id, choices, correct_index, explanation into q
    from public.questions where id = p_question_id;
  if not found or not public.answer_available(p_question_id) then
    raise exception 'question not found' using errcode = 'P0002';
  end if;
  if p_selected is null or p_selected < 0 or p_selected >= jsonb_array_length(q.choices) then
    raise exception 'invalid choice' using errcode = 'P0001';
  end if;

  v_correct := p_selected = q.correct_index;
  if auth.uid() is not null then
    insert into public.progress (user_id, question_id, selected_index, is_correct, answered_at)
    values (auth.uid(), q.id, p_selected, v_correct, now())
    on conflict (user_id, question_id) do update
      set selected_index = excluded.selected_index,
          is_correct = excluded.is_correct,
          answered_at = excluded.answered_at;
  end if;

  return jsonb_build_object(
    'is_correct', v_correct,
    'correct_index', q.correct_index,
    'explanation', coalesce(q.explanation, '')
  );
end $$;

create or replace function public.answer_feedback(p_question_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q record;
  v_correct boolean;
  p_selected integer;
begin
  select id, bank_id, choices, correct_index, explanation into q
    from public.questions where id = p_question_id;
  if not found or not public.answer_available(p_question_id) then
    raise exception 'question not found' using errcode = 'P0002';
  end if;
  select selected_index into p_selected from public.progress where user_id=auth.uid() and question_id=p_question_id;
  if p_selected is null or p_selected < 0 or p_selected >= jsonb_array_length(q.choices) then
    raise exception 'invalid choice' using errcode = 'P0001';
  end if;

  v_correct := p_selected = q.correct_index;
  return jsonb_build_object(
    'is_correct', v_correct,
    'correct_index', q.correct_index,
    'explanation', coalesce(q.explanation, '')
  );
end $$;

create or replace function public.get_deep_dive(p_bank_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_ids uuid[];
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if not public.is_bank_visible(p_bank_id) then
    raise exception 'bank not found' using errcode = 'P0002';
  end if;
  select array_agg(id order by position, created_at) into v_ids
    from public.questions where bank_id = p_bank_id and archived_at is null;
  if exists(select 1 from unnest(v_ids) x where not public.answer_available(x)) then raise exception 'submit the open exam first' using errcode='42501'; end if;
  return public._build_result(coalesce(v_ids, '{}'::uuid[]), '{}'::jsonb);
end $$;

create or replace function public.score_guest_exam(p_question_ids uuid[], p_answers jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_n integer := coalesce(array_length(p_question_ids, 1), 0);
begin
  if v_n = 0 or v_n > 1000 then
    raise exception 'between 1 and 1000 questions are required' using errcode = 'P0001';
  end if;
  if (
    select count(*) from public.questions q
     where q.id = any(p_question_ids) and public.answer_available(q.id)
  ) <> v_n then
    raise exception 'questions not available' using errcode = 'P0002';
  end if;
  return public._build_result(p_question_ids, coalesce(p_answers, '{}'::jsonb));
end $$;

alter table public.quiz_attempts add column abandoned boolean not null default false;

create or replace function public.finish_exam(p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.quiz_attempts;
  v jsonb;
begin
  select * into a from public.quiz_attempts where id = p_attempt_id;
  if not found or a.user_id is distinct from auth.uid() then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;
  if a.abandoned then raise exception 'exam was abandoned'; end if;
  if exists(select 1 from unnest(a.question_ids) x where not public.question_available(x)) then raise exception 'exam content unavailable' using errcode='42501'; end if;
  perform public._finalize_attempt(p_attempt_id);
  select * into a from public.quiz_attempts where id = p_attempt_id;
  v := public._build_result(a.question_ids, a.answers);
  return v || jsonb_build_object('attempt_id', a.id, 'status', a.status);
end $$;

alter table public.quiz_attempts add column flags uuid[] not null default '{}';
create or replace function public._attempt_payload(p_attempt_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare a public.quiz_attempts;
begin
  select * into a from public.quiz_attempts where id = p_attempt_id;
  return jsonb_build_object(
    'attempt_id', a.id,
    'status', a.status,
    'time_limit_seconds', a.time_limit_seconds,
    'flags', a.flags,
    'remaining_seconds', greatest(0, floor(extract(epoch from (
        a.started_at + make_interval(secs => a.time_limit_seconds) - now())))),
    'answers', a.answers,
    'questions', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', q.id, 'bank_id', q.bank_id, 'position', x.ord - 1, 'body', q.body, 'choices', q.choices
               ) order by x.ord)
          from unnest(a.question_ids) with ordinality as x(id, ord)
          join public.questions q on q.id = x.id
      ), '[]'::jsonb)
  );
end $$;

create or replace function public.save_exam_answer(p_attempt_id uuid, p_question_id uuid, p_selected integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.quiz_attempts;
  v_n integer;
begin
  select * into a from public.quiz_attempts
   where id = p_attempt_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'attempt not found' using errcode = 'P0002';
  end if;
  if a.status <> 'in_progress' then
    raise exception 'attempt is closed' using errcode = 'P0001';
  end if;
  if a.time_limit_seconds > 0 and now() > a.started_at + make_interval(secs => a.time_limit_seconds + 60) then
    raise exception 'time is up' using errcode = 'P0001';
  end if;
  if not (p_question_id = any(a.question_ids)) then
    raise exception 'question not in this exam' using errcode = 'P0001';
  end if;
  if not public.question_available(p_question_id) then raise exception 'question unavailable' using errcode='42501'; end if;
  select jsonb_array_length(choices) into v_n from public.questions where id = p_question_id;
  if p_selected is null or v_n is null or p_selected < 0 or p_selected >= v_n then
    raise exception 'invalid choice' using errcode = 'P0001';
  end if;

  update public.quiz_attempts
     set answers = answers || jsonb_build_object(p_question_id::text, p_selected)
   where id = p_attempt_id;
end $$;

create function public.start_custom_exam(p_bank_ids uuid[],p_count integer default 50,p_seconds integer default 0,p_random boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  p_bank_id uuid:=p_bank_ids[1];
  v_att public.quiz_attempts;
  v_ids uuid[];
  v_n integer;
  v_limit integer;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_bank_ids),0) not between 1 and 100 or p_count is null or p_count not between 1 and 1000 or p_seconds is null or p_seconds not between 0 and 14400 then raise exception 'invalid exam options'; end if;
  if exists(select 1 from unnest(p_bank_ids) x where not public.is_bank_visible(x)) then
    raise exception 'bank not found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text,0));
  select * into v_att from public.quiz_attempts
   where user_id = v_uid and mode = 'exam' and status = 'in_progress'
   order by started_at desc limit 1 for update;
  if found then
    if v_att.time_limit_seconds=0 or now() <= v_att.started_at + make_interval(secs => v_att.time_limit_seconds + 60) then
      if exists(select 1 from unnest(v_att.question_ids) x where not public.question_available(x)) then raise exception 'open exam content unavailable'; end if;
      return public._attempt_payload(v_att.id);
    end if;
    -- Expired: score the answers that were saved in time, then start a new attempt.
    perform public._finalize_attempt(v_att.id);
  end if;

  select array_agg(id order by ord) into v_ids from (
   select id,row_number() over(order by case when p_random then random() else 0 end,bank_id,position,created_at) ord
   from public.questions where bank_id=any(p_bank_ids) and archived_at is null
   order by ord limit p_count
  ) chosen;
  v_n := coalesce(array_length(v_ids, 1), 0);
  if v_n = 0 then
    raise exception 'bank has no questions' using errcode = 'P0001';
  end if;
  v_limit := p_seconds;

  insert into public.quiz_attempts
    (user_id, bank_id, mode, score, total, status, answers, question_ids, time_limit_seconds, started_at)
  values (v_uid, p_bank_id, 'exam', 0, v_n, 'in_progress', '{}'::jsonb, v_ids, v_limit, now())
  returning id into v_id;

  return public._attempt_payload(v_id);
end $$;

-- Legacy entry point uses the same serialized engine and preserves the default timer.
create or replace function public.start_exam(p_bank_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 select count(*) into n from public.questions where bank_id=p_bank_id and archived_at is null;
 return public.start_custom_exam(array[p_bank_id],least(greatest(n,1),1000),least(greatest(n*60,60),14400),false);
end $$;
create function public.flag_exam_question(p_attempt uuid,p_question uuid,p_flag boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.quiz_attempts set flags=case when p_flag then array_append(array_remove(flags,p_question),p_question) else array_remove(flags,p_question) end
 where id=p_attempt and user_id=auth.uid() and status='in_progress' and p_question=any(question_ids);
 if not found then raise exception 'attempt unavailable' using errcode='42501'; end if;
end $$;
-- Protect new SECURITY DEFINER functions explicitly (Postgres defaults grant PUBLIC).
do $$ declare f record; begin for f in
 select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname=any(array['question_available','answer_available','media_visible','mark_difficult','record_learning_event','deck_visible','review_flashcard','audit_content','audit_role','archive_questions','staff_overview','student_dashboard','answer_feedback','start_custom_exam','flag_exam_question'])
 loop execute format('revoke all on function %s from public,anon,authenticated',f.signature); end loop; end $$;
grant execute on function public.question_available(uuid),public.answer_available(uuid),public.media_visible(uuid,text),public.deck_visible(uuid) to anon,authenticated;
grant execute on function public.mark_difficult(uuid,boolean),public.review_flashcard(uuid,integer),public.archive_questions(uuid[],boolean),public.staff_overview(),public.student_dashboard(text),public.answer_feedback(uuid),public.start_custom_exam(uuid[],integer,integer,boolean),public.flag_exam_question(uuid,uuid,boolean) to authenticated;

create function public.review_queue() returns jsonb language plpgsql stable security definer set search_path='' as $$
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
 where public.question_available(q.id) and (p.is_correct=false or b.question_id is not null or r.difficult or r.due_at<=now())
 order by case when coalesce(r.due_at<=now(),not p.is_correct,false) then 0 when not p.is_correct then 1 when r.difficult then 2 else 3 end,coalesce(r.due_at,p.answered_at,b.created_at),q.id limit 200
 ) x),'[]');
end $$;
create function public.exam_catalog() returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
 select b.id,b.title,l.id lesson_id,l.title lesson_title,s.id subject_id,s.title subject_title,public.question_count(b) count
 from public.question_banks b join public.lessons l on l.id=b.lesson_id join public.subjects s on s.id=l.subject_id
 where public.is_bank_visible(b.id) order by s.sort_order,l.sort_order,b.sort_order limit 1000
 ) x;
$$;
revoke all on function public.review_queue(),public.exam_catalog() from public,anon;
grant execute on function public.review_queue() to authenticated;
grant execute on function public.exam_catalog() to anon,authenticated;
create or replace function public.question_count(bank public.question_banks)
returns bigint language sql stable security invoker set search_path='' as $$
 select count(q.id) from public.questions q where q.bank_id=bank.id and q.archived_at is null;
$$;
create function public.freeze_exam_content() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if TG_OP='UPDATE' and new.body is not distinct from old.body and new.choices is not distinct from old.choices and new.correct_index is not distinct from old.correct_index and new.explanation is not distinct from old.explanation and new.archived_at is not distinct from old.archived_at then return new; end if;
 if exists(select 1 from public.quiz_attempts a where a.status='in_progress' and old.id=any(a.question_ids)) then
 raise exception 'submit open exams before editing these questions'; end if;
 return coalesce(new,old);
end $$;
revoke all on function public.freeze_exam_content() from public,anon,authenticated;
create trigger freeze_exam_content before update or delete on public.questions for each row execute function public.freeze_exam_content();

create or replace function public.staff_list_questions(p_bank_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'only staff can read answers' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id, 'bank_id', q.bank_id, 'position', q.position, 'body', q.body,
      'choices', q.choices, 'correct_index', q.correct_index,
      'explanation', coalesce(q.explanation, ''), 'archived_at', q.archived_at
    ) order by q.position, q.created_at)
    from public.questions q where q.bank_id = p_bank_id
  ), '[]'::jsonb);
end $$;

create or replace function public._build_result(p_ids uuid[], p_answers jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_items jsonb;
  v_score integer;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'question_id', q.id, 'bank_id', q.bank_id,
           'topic', (select l.title from public.question_banks b join public.lessons l on l.id=b.lesson_id where b.id=q.bank_id),
           'position', x.ord - 1,
           'body', q.body,
           'choices', q.choices,
           'selected', case when p_answers ? q.id::text then (p_answers ->> q.id::text)::integer end,
           'correct_index', q.correct_index,
           'is_correct', coalesce((p_answers ->> q.id::text)::integer = q.correct_index, false),
           'explanation', coalesce(q.explanation, '')
         ) order by x.ord), '[]'::jsonb),
         count(*) filter (where coalesce((p_answers ->> q.id::text)::integer = q.correct_index, false))
    into v_items, v_score
    from unnest(p_ids) with ordinality as x(id, ord)
    join public.questions q on q.id = x.id;

  return jsonb_build_object(
    'score', coalesce(v_score, 0),
    'total', coalesce(array_length(p_ids, 1), 0),
    'items', v_items
  );
end $$;

create or replace function public.replace_bank_questions(
  p_bank_id uuid,
  p_items jsonb,
  p_mode text default 'append'
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_choices jsonb;
  v_count integer := 0;
  v_base integer := 0;
  v_correct numeric;
begin
  if not public.is_staff() then
    raise exception 'only staff can import questions' using errcode = '42501';
  end if;
  if p_mode not in ('append', 'replace') then
    raise exception 'invalid mode' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.question_banks where id = p_bank_id) then
    raise exception 'bank not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'items must be an array' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) not between 1 and 1000 then
    raise exception 'between 1 and 1000 questions are required' using errcode = 'P0001';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_count := v_count + 1;

    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'question % is not an object', v_count using errcode = 'P0001';
    end if;

    if jsonb_typeof(v_item -> 'body') is distinct from 'string' then
      raise exception 'question % has no body', v_count using errcode = 'P0001';
    end if;
    if char_length(btrim(v_item ->> 'body')) not between 1 and 5000 then
      raise exception 'question % has an invalid body', v_count using errcode = 'P0001';
    end if;

    v_choices := v_item -> 'choices';
    if jsonb_typeof(v_choices) is distinct from 'array' then
      raise exception 'question % has no choices', v_count using errcode = 'P0001';
    end if;
    if jsonb_array_length(v_choices) not between 2 and 10 then
      raise exception 'question % must have 2 to 10 choices', v_count using errcode = 'P0001';
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_choices) c
      where jsonb_typeof(c) is distinct from 'string'
         or char_length(btrim(c #>> '{}')) not between 1 and 1000
    ) then
      raise exception 'question % has an invalid choice', v_count using errcode = 'P0001';
    end if;

    if jsonb_typeof(v_item -> 'correct_index') is distinct from 'number' then
      raise exception 'question % has no correct_index', v_count using errcode = 'P0001';
    end if;
    v_correct := (v_item ->> 'correct_index')::numeric;
    if v_correct <> trunc(v_correct) or v_correct < 0 or v_correct >= jsonb_array_length(v_choices) then
      raise exception 'question % has an out-of-range correct_index', v_count using errcode = 'P0001';
    end if;

    if v_item ? 'explanation' and jsonb_typeof(v_item -> 'explanation') not in ('string', 'null') then
      raise exception 'question % has an invalid explanation', v_count using errcode = 'P0001';
    end if;
    if char_length(coalesce(v_item ->> 'explanation', '')) > 5000 then
      raise exception 'question % explanation is too long', v_count using errcode = 'P0001';
    end if;
  end loop;

  if p_mode = 'replace' then
    delete from public.questions where bank_id = p_bank_id;
  else
    select coalesce(max(position) + 1, 0) into v_base from public.questions where bank_id = p_bank_id;
  end if;

  insert into public.questions (bank_id, position, body, choices, correct_index, explanation)
  select
    p_bank_id,
    v_base + (src.ord - 1),
    btrim(src.item ->> 'body'),
    (select jsonb_agg(btrim(c #>> '{}') order by cs.c_ord)
       from jsonb_array_elements(src.item -> 'choices') with ordinality as cs(c, c_ord)),
    (src.item ->> 'correct_index')::integer,
    nullif(btrim(coalesce(src.item ->> 'explanation', '')), '')
  from jsonb_array_elements(p_items) with ordinality as src(item, ord);

  insert into public.activity_log(actor_id,action,entity,entity_id) values(auth.uid(),'import:'||p_mode,'question_banks',p_bank_id);
  return v_count;
end $$;


-- An unavailable or untimed session can be closed deliberately without losing its saved answers.
create function public.abandon_exam(p_attempt uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.quiz_attempts set status='submitted',abandoned=true,finished_at=now()
 where id=p_attempt and user_id=auth.uid() and status='in_progress';
 if not found then raise exception 'attempt unavailable' using errcode='42501'; end if;
end $$;
revoke all on function public.abandon_exam(uuid) from public,anon;
grant execute on function public.abandon_exam(uuid) to authenticated;

notify pgrst,'reload schema';
commit;
