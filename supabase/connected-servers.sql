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

alter table public.connected_servers enable row level security;
revoke all on public.connected_servers from public, anon, authenticated;
grant select, insert, update, delete on public.connected_servers to authenticated;

drop policy if exists own_connected_servers_select on public.connected_servers;
create policy own_connected_servers_select on public.connected_servers
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists own_connected_servers_insert on public.connected_servers;
create policy own_connected_servers_insert on public.connected_servers
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists own_connected_servers_update on public.connected_servers;
create policy own_connected_servers_update on public.connected_servers
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists own_connected_servers_delete on public.connected_servers;
create policy own_connected_servers_delete on public.connected_servers
  for delete to authenticated
  using ((select auth.uid()) = user_id);
