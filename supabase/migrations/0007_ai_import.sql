-- MED26 Phase 7: additive staging only. No existing grants, policies or rows are changed.
begin;
create table public.ai_import_settings (
  id boolean primary key default true check (id),
  jobs_per_user_day integer not null default 3 check (jobs_per_user_day between 1 and 10),
  calls_per_day integer not null default 30 check (calls_per_day between 1 and 100),
  call_gap_seconds integer not null default 30 check (call_gap_seconds between 30 and 3600)
);
insert into public.ai_import_settings (id) values (true);
create table public.ai_import_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  bank_id uuid not null references public.question_banks(id) on delete cascade,
  bucket text not null check (bucket in ('question-pdfs','ai-import-pdfs')),
  path text not null,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  mode text not null check (mode in ('extract','generate')),
  requested_count integer not null check (requested_count between 1 and 20),
  page_count integer not null check (page_count between 1 and 100),
  covered_pages integer not null check (covered_pages between 1 and 100),
  total_batches integer not null check (total_batches between 1 and 50),
  next_batch integer not null default 0,
  status text not null default 'pending' check (status in ('pending','complete','cancelled','imported')),
  lease uuid, lease_until timestamptz,
  error_code text,
  imported_count integer,
  review jsonb,
  key_pages integer[] not null default '{}' check (cardinality(key_pages)<=2),
  created_at timestamptz not null default now()
);
create unique index ai_import_content_once on public.ai_import_jobs(user_id, bank_id, sha256, mode, requested_count, key_pages) where status <> 'cancelled';
create table public.ai_import_batches (
  job_id uuid not null references public.ai_import_jobs(id) on delete cascade,
  batch_index integer not null,
  attempts integer not null default 0,
  result jsonb,
  primary key(job_id,batch_index)
);
create table public.ai_import_calls (id bigint generated always as identity primary key, user_id uuid not null, created_at timestamptz not null default now());
create index ai_import_calls_time on public.ai_import_calls(created_at);
create table public.ai_import_requests (user_id uuid not null, window_start timestamptz not null, count integer not null, starts integer not null default 0, primary key(user_id,window_start));
create index ai_import_jobs_user_time on public.ai_import_jobs(user_id,created_at);
alter table public.ai_import_settings enable row level security;
alter table public.ai_import_jobs enable row level security;
alter table public.ai_import_batches enable row level security;
alter table public.ai_import_calls enable row level security;
alter table public.ai_import_requests enable row level security;
revoke all on public.ai_import_settings, public.ai_import_jobs, public.ai_import_batches, public.ai_import_calls, public.ai_import_requests from public, anon, authenticated;
grant all on public.ai_import_settings, public.ai_import_jobs, public.ai_import_batches, public.ai_import_calls, public.ai_import_requests to service_role;
grant usage, select on sequence public.ai_import_calls_id_seq to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('ai-import-pdfs','ai-import-pdfs',false,20971520,array['application/pdf']);
create policy ai_pdf_insert on storage.objects for insert to authenticated with check (
 bucket_id='ai-import-pdfs' and public.is_staff() and owner_id=auth.uid()::text
 and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$')
 and exists(select 1 from public.question_banks b where b.id::text=split_part(name,'/',2))
);
create policy ai_pdf_select on storage.objects for select to authenticated using (bucket_id='ai-import-pdfs' and public.is_staff() and owner_id=auth.uid()::text);
create policy ai_pdf_delete on storage.objects for delete to authenticated using (bucket_id='ai-import-pdfs' and public.is_staff() and owner_id=auth.uid()::text);
-- No UPDATE policy: uploads are immutable for authenticated clients.

create function public.ai_import_guard(p_user uuid,p_start boolean default false) returns void language plpgsql security definer set search_path='' as $$
declare v_count integer; v_starts integer;
begin
 if not exists(select 1 from public.profiles where id=p_user and role in ('owner','admin')) then raise exception 'forbidden'; end if;
 insert into public.ai_import_requests(user_id,window_start,count,starts) values(p_user,date_trunc('minute',now()),1,case when p_start then 1 else 0 end)
 on conflict(user_id,window_start) do update set count=ai_import_requests.count+1,starts=ai_import_requests.starts+case when p_start then 1 else 0 end returning count,starts into v_count,v_starts;
 if v_count>60 or v_starts>3 then raise exception 'request_limit'; end if;
end $$;

create function public.ai_import_source(p_user uuid,p_bank uuid,p_bucket text,p_path text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=p_user and role in ('owner','admin')) then raise exception 'forbidden'; end if;
 if not exists(select 1 from public.question_banks where id=p_bank) then raise exception 'invalid_source'; end if;
 if p_bucket='question-pdfs' then
   if not exists(select 1 from public.question_banks where id=p_bank and pdf_path=p_path) then raise exception 'invalid_source'; end if;
 elsif p_bucket='ai-import-pdfs' then
   if p_path !~ ('^'||p_user::text||'/'||p_bank::text||'/[0-9a-f-]{36}\.pdf$') then raise exception 'invalid_source'; end if;
 else raise exception 'invalid_source'; end if;
 if not exists(select 1 from storage.objects where bucket_id=p_bucket and name=p_path
   and (p_bucket='question-pdfs' or owner_id=p_user::text)
   and metadata->>'mimetype'='application/pdf' and (metadata->>'size')::bigint between 8 and 20971520) then raise exception 'invalid_source'; end if;
end $$;

create function public.ai_import_create(p_user uuid,p_bank uuid,p_bucket text,p_path text,p_sha text,p_mode text,p_count integer,p_pages integer,p_covered integer,p_batches integer,p_keys integer[] default '{}')
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 perform pg_advisory_xact_lock(700026);
 perform public.ai_import_source(p_user,p_bank,p_bucket,p_path);
 if cardinality(p_keys)>2 or exists(select 1 from unnest(p_keys) k where k is null or k<1 or k>p_pages) then raise exception 'invalid_source'; end if;
 select id into v_id from public.ai_import_jobs where user_id=p_user and bank_id=p_bank and sha256=p_sha and mode=p_mode and requested_count=p_count and key_pages=p_keys and status<>'cancelled';
 if found then return v_id; end if;
 if (select count(*) from public.ai_import_jobs where user_id=p_user and created_at>=date_trunc('day',now())) >= (select jobs_per_user_day from public.ai_import_settings where id) then raise exception 'daily_job_limit'; end if;
 insert into public.ai_import_jobs(user_id,bank_id,bucket,path,sha256,mode,requested_count,page_count,covered_pages,total_batches,key_pages)
 values(p_user,p_bank,p_bucket,p_path,p_sha,p_mode,p_count,p_pages,p_covered,p_batches,p_keys) returning id into v_id;
 return v_id;
end $$;

create function public.ai_import_claim(p_user uuid,p_job uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.ai_import_jobs; v_attempt integer; v_lease uuid := gen_random_uuid(); s public.ai_import_settings;
begin
 perform pg_advisory_xact_lock(700026);
 select * into j from public.ai_import_jobs where id=p_job and user_id=p_user for update;
 if not found then raise exception 'not_found'; end if;
 if j.status<>'pending' then raise exception 'not_pending'; end if;
 if j.lease_until>now() then raise exception 'batch_busy'; end if;
 select * into s from public.ai_import_settings where id;
 if exists(select 1 from public.ai_import_calls where created_at>now()-make_interval(secs=>s.call_gap_seconds)) then raise exception 'rate_limit'; end if;
 if (select count(*) from public.ai_import_calls where created_at>=date_trunc('day',now()))>=s.calls_per_day then raise exception 'daily_call_limit'; end if;
 insert into public.ai_import_batches(job_id,batch_index,attempts) values(j.id,j.next_batch,1)
 on conflict(job_id,batch_index) do update set attempts=ai_import_batches.attempts+1 returning attempts into v_attempt;
 if v_attempt>3 then raise exception 'retry_limit'; end if;
 insert into public.ai_import_calls(user_id) values(p_user);
 update public.ai_import_jobs set lease=v_lease,lease_until=now()+interval '100 seconds',error_code=null where id=j.id;
 return jsonb_build_object('lease',v_lease,'index',j.next_batch);
end $$;

create function public.ai_import_finish(p_user uuid,p_job uuid,p_lease uuid,p_result jsonb,p_error text default null) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.ai_import_jobs;
begin
 select * into j from public.ai_import_jobs where id=p_job and user_id=p_user for update;
 if not found or j.status<>'pending' or j.lease is distinct from p_lease or j.lease_until<now() then return false; end if;
 if p_error is not null then
   update public.ai_import_jobs set lease=null,lease_until=null,error_code=left(p_error,50) where id=j.id;
   return true;
 end if;
 if p_result->>'complete' is distinct from 'true' or jsonb_typeof(p_result->'questions') is distinct from 'array' then raise exception 'incomplete_output'; end if;
 if octet_length(p_result::text)+(select coalesce(sum(octet_length(result::text)),0) from public.ai_import_batches where job_id=j.id)>5242880 then raise exception 'job_size_limit'; end if;
 update public.ai_import_batches set result=p_result where job_id=j.id and batch_index=j.next_batch;
 update public.ai_import_jobs set next_batch=next_batch+1, status=case when next_batch+1=total_batches then 'complete' else 'pending' end, lease=null,lease_until=null,error_code=null where id=j.id;
 return true;
end $$;

create function public.ai_import_save_review(p_job uuid,p_review jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_staff() then raise exception 'forbidden' using errcode='42501'; end if;
 if jsonb_typeof(p_review) is distinct from 'array' or jsonb_array_length(p_review)>1000 or octet_length(p_review::text)>5242880 then raise exception 'invalid_review'; end if;
 update public.ai_import_jobs set review=p_review where id=p_job and user_id=auth.uid() and status='complete';
 if not found then raise exception 'not_found'; end if;
end $$;
revoke all on function public.ai_import_save_review(uuid,jsonb) from public,anon;
grant execute on function public.ai_import_save_review(uuid,jsonb) to authenticated;

-- Authenticated staff call this final RPC with reviewed drafts. The existing importer validates ALL fields.
create function public.ai_import_approve(p_job uuid,p_items jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare j public.ai_import_jobs; v_items jsonb; v_count integer; v_published boolean;
begin
 if not public.is_staff() then raise exception 'forbidden' using errcode='42501'; end if;
 select * into j from public.ai_import_jobs where id=p_job and user_id=auth.uid() for update;
 if not found then raise exception 'not_found'; end if;
 if j.status='imported' then return j.imported_count; end if;
 if j.status<>'complete' then raise exception 'incomplete_job'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 1000 or octet_length(p_items::text)>5242880 then raise exception 'invalid_items'; end if;
 select is_published into v_published from public.question_banks where id=j.bank_id for update;
 if v_published then raise exception 'unpublish_before_import'; end if;
 -- Stem duplicates are conservative: changed options still require staff attention, never a second automatic insert.
 select coalesce(jsonb_agg(item order by ord),'[]'::jsonb) into v_items from (
   select distinct on (lower(regexp_replace(btrim(x.item->>'body'),'\s+',' ','g'))) x.item,x.ord
   from jsonb_array_elements(p_items) with ordinality x(item,ord)
   where not exists(select 1 from public.questions q where q.bank_id=j.bank_id and lower(regexp_replace(btrim(q.body),'\s+',' ','g'))=lower(regexp_replace(btrim(x.item->>'body'),'\s+',' ','g')))
   order by lower(regexp_replace(btrim(x.item->>'body'),'\s+',' ','g')),ord
 ) unique_items;
 if jsonb_array_length(v_items)=0 then v_count:=0;
 else v_count:=public.replace_bank_questions(j.bank_id,v_items,'append'); end if;
 update public.ai_import_jobs set status='imported',imported_count=v_count where id=j.id;
 return v_count;
end $$;

revoke all on function public.ai_import_guard(uuid,boolean), public.ai_import_source(uuid,uuid,text,text), public.ai_import_create(uuid,uuid,text,text,text,text,integer,integer,integer,integer,integer[]), public.ai_import_claim(uuid,uuid), public.ai_import_finish(uuid,uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.ai_import_guard(uuid,boolean), public.ai_import_source(uuid,uuid,text,text), public.ai_import_create(uuid,uuid,text,text,text,text,integer,integer,integer,integer,integer[]), public.ai_import_claim(uuid,uuid), public.ai_import_finish(uuid,uuid,uuid,jsonb,text) to service_role;
revoke all on function public.ai_import_approve(uuid,jsonb) from public,anon;
grant execute on function public.ai_import_approve(uuid,jsonb) to authenticated;
commit;
