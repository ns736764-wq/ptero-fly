create table if not exists public.server_members (
  server_id text not null check (server_id ~ '^[a-z0-9-]+$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','operator','viewer')),
  primary key (server_id,user_id)
);
create or replace function public.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
    or not exists (
      select 1
      from auth.mfa_factors
      where user_id = (select auth.uid())
        and status = 'verified'
    )
  );
$$;
revoke all on function public.mfa_satisfied() from public, anon;
grant execute on function public.mfa_satisfied() to authenticated;

alter table public.server_members enable row level security;
revoke all on public.server_members from public, anon, authenticated;
grant select on public.server_members to authenticated;
drop policy if exists own_memberships on public.server_members;
create policy own_memberships on public.server_members
  for select to authenticated
  using ((select auth.uid()) = user_id and (select public.mfa_satisfied()));

-- Owners may grant/revoke access for other existing accounts on their own server.
create or replace function public.set_server_member(s text, target uuid, new_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.mfa_satisfied() or target = auth.uid() or not exists (
    select 1 from public.server_members where server_id=s and user_id=auth.uid() and role='owner'
  ) then raise exception 'Access denied'; end if;
  if new_role = 'remove' then
    delete from public.server_members where server_id=s and user_id=target and role <> 'owner';
  elsif new_role in ('viewer','operator') then
    insert into public.server_members values(s,target,new_role)
    on conflict(server_id,user_id) do update set role=excluded.role where server_members.role <> 'owner';
  else raise exception 'Invalid role'; end if;
  if not found then raise exception 'Membership unchanged'; end if;
end $$;
revoke all on function public.set_server_member(text,uuid,text) from public,anon;
grant execute on function public.set_server_member(text,uuid,text) to authenticated;
