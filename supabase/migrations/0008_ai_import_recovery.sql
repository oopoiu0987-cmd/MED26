-- Durable single-page checkpoints and bounded recovery. Existing questions/results are untouched.
begin;
alter table public.ai_import_batches
 add column adaptive boolean not null default false,
 add column parts jsonb not null default '{}'::jsonb,
 add column recoveries integer not null default 0 check (recoveries between 0 and 2),
 add column not_before timestamptz,
 add column last_error text;

create function public.ai_import_claim_v2(p_user uuid,p_job uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j public.ai_import_jobs; b public.ai_import_batches; s public.ai_import_settings;
 v_lease uuid:=gen_random_uuid(); v_part integer:=0; v_start integer; v_end integer; v_count integer; v_delay integer;
begin
 perform pg_advisory_xact_lock(700026);
 select * into j from public.ai_import_jobs where id=p_job and user_id=p_user for update;
 if not found then raise exception 'not_found'; end if;
 if not exists(select 1 from public.profiles where id=p_user and role in ('owner','admin')) then raise exception 'forbidden'; end if;
 if j.status<>'pending' then raise exception 'not_pending'; end if;
 if j.lease_until>now() then raise exception 'batch_busy'; end if;
 insert into public.ai_import_batches(job_id,batch_index) values(j.id,j.next_batch) on conflict do nothing;
 select * into b from public.ai_import_batches where job_id=j.id and batch_index=j.next_batch for update;
 if b.attempts>=3 then raise exception 'retry_limit'; end if;
 select * into s from public.ai_import_settings where id;
 select greatest(0,ceil(extract(epoch from greatest(b.not_before,
  (select max(created_at)+make_interval(secs=>s.call_gap_seconds) from public.ai_import_calls))-now())))::integer into v_delay;
 if v_delay>0 then raise exception 'rate_limit' using detail=v_delay::text; end if;
 if (select count(*) from public.ai_import_calls where created_at>=date_trunc('day',now()))>=s.calls_per_day then raise exception 'daily_call_limit'; end if;
 v_start:=j.next_batch*2+1; v_end:=least(v_start+1,j.covered_pages);
 v_count:=j.requested_count/j.total_batches+case when j.next_batch<j.requested_count%j.total_batches then 1 else 0 end;
 if b.adaptive then
   v_part:=case when b.parts ? '0' then 1 else 0 end;
   v_count:=v_count/(v_end-v_start+1)+case when v_part<v_count%(v_end-v_start+1) then 1 else 0 end;
   v_start:=v_start+v_part; v_end:=v_start;
 end if;
 -- Zero-count generation checkpoints do not call Gemini and consume no provider quota.
 if j.mode='extract' or v_count>0 then
   insert into public.ai_import_calls(user_id) values(p_user);
   update public.ai_import_batches set attempts=attempts+1 where job_id=j.id and batch_index=j.next_batch;
 end if;
 update public.ai_import_jobs set lease=v_lease,lease_until=now()+interval '100 seconds',error_code=null where id=j.id;
 return jsonb_build_object('lease',v_lease,'index',j.next_batch,'part',v_part,'start',v_start,'end',v_end,'count',v_count,'adaptive',b.adaptive);
end $$;

create function public.ai_import_finish_v2(p_user uuid,p_job uuid,p_lease uuid,p_part integer,p_result jsonb,p_error text default null,p_retry_after integer default 0)
returns boolean language plpgsql security definer set search_path='' as $$
declare j public.ai_import_jobs; b public.ai_import_batches; v_parts jsonb; v_result jsonb; v_expected integer;
begin
 select * into j from public.ai_import_jobs where id=p_job and user_id=p_user for update;
 if not found or j.status<>'pending' or p_lease is null or j.lease_until is null or j.lease is distinct from p_lease or j.lease_until<now() then return false; end if;
 select * into b from public.ai_import_batches where job_id=j.id and batch_index=j.next_batch for update;
 if p_error is not null then
   update public.ai_import_batches set
     adaptive=adaptive or p_error in ('provider_timeout','processing_timeout','incomplete_output','batch_size_limit'),
     not_before=now()+make_interval(secs=>greatest(0,least(coalesce(p_retry_after,0),3600))),last_error=left(p_error,50)
   where job_id=j.id and batch_index=j.next_batch;
   return public.ai_import_finish(p_user,p_job,p_lease,null,p_error);
 end if;
 if p_result->>'complete' is distinct from 'true' or jsonb_typeof(p_result->'questions') is distinct from 'array' or jsonb_typeof(p_result->'warnings') is distinct from 'array' then raise exception 'incomplete_output'; end if;
 v_expected:=case when b.adaptive and b.parts ? '0' then 1 else 0 end;
 if p_part is distinct from v_expected then raise exception 'invalid_part'; end if;
 v_parts:=b.parts||jsonb_build_object(p_part::text,p_result);
 if octet_length(v_parts::text)+(select coalesce(sum(octet_length(result::text)),0) from public.ai_import_batches where job_id=j.id)>5242880 then raise exception 'job_size_limit'; end if;
 update public.ai_import_batches set parts=v_parts,attempts=0,last_error=null,not_before=null where job_id=j.id and batch_index=j.next_batch;
 if b.adaptive and p_part=0 and j.next_batch*2+1<j.covered_pages then
   update public.ai_import_jobs set lease=null,lease_until=null,error_code=null where id=j.id;
   return true;
 end if;
 select jsonb_build_object('complete',true,'questions',coalesce((select jsonb_agg(q order by p.key::integer,qord) from jsonb_each(v_parts) p cross join lateral jsonb_array_elements(p.value->'questions') with ordinality as qs(q,qord)),'[]'::jsonb),
 'warnings',coalesce((select jsonb_agg(w order by p.key::integer,word) from jsonb_each(v_parts) p cross join lateral jsonb_array_elements(p.value->'warnings') with ordinality as ws(w,word)),'[]'::jsonb)) into v_result;
 -- Existing finalizer atomically advances the logical batch and enforces total size limits.
 return public.ai_import_finish(p_user,p_job,p_lease,v_result);
end $$;

create function public.ai_import_recover(p_user uuid,p_job uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare j public.ai_import_jobs; b public.ai_import_batches;
begin
 perform pg_advisory_xact_lock(700026);
 select * into j from public.ai_import_jobs where id=p_job and user_id=p_user for update;
 if not found then raise exception 'not_found'; end if;
 if not exists(select 1 from public.profiles where id=p_user and role in ('owner','admin')) then raise exception 'forbidden'; end if;
 if j.status<>'pending' then raise exception 'not_pending'; end if;
 if j.lease_until>now() then raise exception 'batch_busy'; end if;
 select * into b from public.ai_import_batches where job_id=j.id and batch_index=j.next_batch for update;
 if not found or b.attempts<3 then raise exception 'recovery_not_needed'; end if;
 if b.recoveries>=2 then raise exception 'recovery_limit'; end if;
 update public.ai_import_batches set attempts=0,recoveries=recoveries+1,adaptive=true,
 not_before=greatest(coalesce(not_before,now()),now()+interval '60 seconds') where job_id=j.id and batch_index=j.next_batch;
 update public.ai_import_jobs set lease=null,lease_until=null,error_code=null where id=j.id;
 return true;
end $$;
-- Retire old worker entry points; their validated finalizer remains callable internally by the definer.
revoke execute on function public.ai_import_claim(uuid,uuid),public.ai_import_finish(uuid,uuid,uuid,jsonb,text) from service_role;
revoke all on function public.ai_import_claim_v2(uuid,uuid),public.ai_import_finish_v2(uuid,uuid,uuid,integer,jsonb,text,integer),public.ai_import_recover(uuid,uuid) from public,anon,authenticated;
grant execute on function public.ai_import_claim_v2(uuid,uuid),public.ai_import_finish_v2(uuid,uuid,uuid,integer,jsonb,text,integer),public.ai_import_recover(uuid,uuid) to service_role;
notify pgrst, 'reload schema';
commit;
