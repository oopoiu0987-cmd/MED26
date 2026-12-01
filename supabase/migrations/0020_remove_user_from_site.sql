-- MED26: owner-only removal of a user from the site.
-- This removes the public profile and dependent MED26 data, but does not
-- delete the person's Google/Auth account.
create or replace function public.remove_user_from_site(target_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'only the owner can remove users' using errcode = '42501';
  end if;
  if target_user = auth.uid() then
    raise exception 'the owner cannot remove their own account' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = target_user and role = 'owner') then
    raise exception 'the owner cannot be removed' using errcode = '42501';
  end if;
  delete from public.profiles where id = target_user;
end;
$$;

revoke execute on function public.remove_user_from_site(uuid) from public;
grant execute on function public.remove_user_from_site(uuid) to authenticated;
