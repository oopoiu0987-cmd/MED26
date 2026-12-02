-- MED26: activity history is private to the owner.
create or replace function public.list_admin_activity(p_limit integer default 100)
returns table (
  id bigint,
  actor_id uuid,
  actor_name text,
  actor_email text,
  action text,
  entity text,
  entity_id uuid,
  details jsonb,
  created_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then
    raise exception 'owner only' using errcode = '42501';
  end if;
  return query
    select a.id, a.actor_id, p.full_name, p.email, a.action, a.entity,
           a.entity_id, a.details, a.created_at
      from public.activity_log a
      left join public.profiles p on p.id = a.actor_id
     order by a.id desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;
