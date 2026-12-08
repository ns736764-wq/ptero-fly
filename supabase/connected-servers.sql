create table if not exists public.connected_servers (
  id text not null check (id ~ '^[a-z0-9-]+$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  panel text not null check (panel ~ '^https://'),
  identifier text not null check (identifier ~ '^[a-zA-Z0-9-]+$'),
  token text,
  address text,
  plan text,
  renewal text,
  version text,
  sftp text,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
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

alter table public.connected_servers enable row level security;
revoke all on public.connected_servers from public, anon, authenticated;
grant all on public.connected_servers to service_role;
grant select (id, user_id, name, panel, identifier, address, plan, renewal, version, sftp, created_at)
  on public.connected_servers to authenticated;
grant insert (id, user_id, name, panel, identifier, token, address, plan, renewal, version, sftp)
  on public.connected_servers to authenticated;
grant update (name, panel, identifier, token, address, plan, renewal, version, sftp)
  on public.connected_servers to authenticated;
grant delete on public.connected_servers to authenticated;

drop policy if exists own_connected_servers_select on public.connected_servers;
create policy own_connected_servers_select on public.connected_servers
  for select to authenticated
  using ((select auth.uid()) = user_id and (select public.mfa_satisfied()));

drop policy if exists own_connected_servers_insert on public.connected_servers;
create policy own_connected_servers_insert on public.connected_servers
  for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.mfa_satisfied()));

drop policy if exists own_connected_servers_update on public.connected_servers;
create policy own_connected_servers_update on public.connected_servers
  for update to authenticated
  using ((select auth.uid()) = user_id and (select public.mfa_satisfied()))
  with check ((select auth.uid()) = user_id and (select public.mfa_satisfied()));

drop policy if exists own_connected_servers_delete on public.connected_servers;
create policy own_connected_servers_delete on public.connected_servers
  for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.mfa_satisfied()));
