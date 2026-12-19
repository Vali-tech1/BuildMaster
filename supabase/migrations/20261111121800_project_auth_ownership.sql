-- Existing unowned rows are assigned to the verified Valdrin Auth user.

alter table public.projects
  add column if not exists pronari_id uuid;

alter table public.projects
  alter column pronari_id set default auth.uid();

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'projects_pronari_id_fkey'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_pronari_id_fkey
      foreign key (pronari_id) references auth.users(id);
  end if;
end
$$;

drop policy if exists "Public can read demo projects" on public.projects;
drop policy if exists "Public can add demo projects" on public.projects;
drop policy if exists authenticated_select_own_projects on public.projects;
drop policy if exists authenticated_insert_own_projects on public.projects;
drop policy if exists authenticated_update_own_projects on public.projects;

revoke all privileges on table public.projects from anon, PUBLIC;

do $$
declare
  legacy_owner_id constant uuid := '4dc3e09d-bd82-4c9a-a30c-46b66d30029c';
begin
  if exists (select 1 from public.projects where pronari_id is null) and not exists (
    select 1 from auth.users where id = legacy_owner_id
  ) then
    raise exception 'The configured legacy owner does not exist in auth.users.';
  end if;

  if exists (
    select 1 from public.projects where pronari_id is null
  ) then
    update public.projects
    set pronari_id = legacy_owner_id
    where pronari_id is null;
  end if;
end
$$;

alter table public.projects
  alter column pronari_id set not null;

alter table public.projects enable row level security;

do $$
begin
  if exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'projects'
      and policyname not in (
        'authenticated_select_own_projects',
        'authenticated_insert_own_projects',
        'authenticated_update_own_projects'
      )
  ) then
    raise exception
      'Unexpected projects RLS policy found. Inspect it before applying ownership policies.';
  end if;
end
$$;

create policy authenticated_select_own_projects
  on public.projects
  for select
  to authenticated
  using (pronari_id = auth.uid());

create policy authenticated_insert_own_projects
  on public.projects
  for insert
  to authenticated
  with check (pronari_id = auth.uid());

create policy authenticated_update_own_projects
  on public.projects
  for update
  to authenticated
  using (pronari_id = auth.uid())
  with check (pronari_id = auth.uid());

grant select, insert, update on table public.projects to authenticated;
revoke delete on table public.projects from authenticated;

do $$
declare
  project_policy_count integer;
begin
  if not (
    select relrowsecurity
    from pg_class
    where oid = 'public.projects'::regclass
  ) then
    raise exception 'RLS is not enabled on public.projects.';
  end if;

  if has_table_privilege('anon', 'public.projects', 'select')
    or has_table_privilege('anon', 'public.projects', 'insert')
    or has_table_privilege('anon', 'public.projects', 'update')
    or has_table_privilege('anon', 'public.projects', 'delete') then
    raise exception 'The anon role still has privileges on public.projects.';
  end if;

  select count(*) into project_policy_count
  from pg_policies
  where schemaname = 'public'
    and tablename = 'projects'
    and policyname in (
      'authenticated_select_own_projects',
      'authenticated_insert_own_projects',
      'authenticated_update_own_projects'
    );

  if project_policy_count <> 3 or exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'projects'
      and (
        (policyname = 'authenticated_select_own_projects'
          and (cmd <> 'SELECT' or roles <> array['authenticated']::name[]))
        or (policyname = 'authenticated_insert_own_projects'
          and (cmd <> 'INSERT' or roles <> array['authenticated']::name[]))
        or (policyname = 'authenticated_update_own_projects'
          and (cmd <> 'UPDATE' or roles <> array['authenticated']::name[]))
      )
  ) then
    raise exception 'The expected authenticated ownership policies are missing or misconfigured.';
  end if;
end
$$;

select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'projects'
order by policyname;
