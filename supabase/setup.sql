-- Initial setup for an empty project only.
-- For an existing installation, use the ownership migration instead.

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text,
  description text,
  status text not null default 'Planned'
    check (status in ('In Progress', 'Completed', 'Delayed', 'Planned')),
  progress integer not null default 0
    check (progress between 0 and 100),
  budget numeric(12, 2) not null default 0
    check (budget >= 0),
  expenses numeric(12, 2) not null default 0
    check (expenses >= 0),
  created_at timestamptz not null default now(),
  is_demo boolean not null default false,
  pronari_id uuid not null default auth.uid()
    references auth.users(id)
);

alter table public.projects enable row level security;

drop policy if exists authenticated_select_own_projects on public.projects;
create policy authenticated_select_own_projects
  on public.projects
  for select
  to authenticated
  using (pronari_id = auth.uid());

drop policy if exists authenticated_insert_own_projects on public.projects;
create policy authenticated_insert_own_projects
  on public.projects
  for insert
  to authenticated
  with check (pronari_id = auth.uid());

drop policy if exists authenticated_update_own_projects on public.projects;
create policy authenticated_update_own_projects
  on public.projects
  for update
  to authenticated
  using (pronari_id = auth.uid())
  with check (pronari_id = auth.uid());

revoke all privileges on table public.projects from anon, PUBLIC;
grant select, insert, update on public.projects to authenticated;
