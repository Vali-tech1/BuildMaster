create extension if not exists pgcrypto with schema extensions;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.organization_memberships (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member'
    check (role in ('owner_admin', 'member')),
  is_active boolean not null default true,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists organization_memberships_one_default_idx
  on public.organization_memberships (user_id)
  where is_default;

create table if not exists public.project_memberships (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null
    check (role in ('project_manager', 'site_supervisor', 'worker', 'finance')),
  is_active boolean not null default true,
  assigned_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index if not exists project_memberships_user_active_idx
  on public.project_memberships (user_id, project_id)
  where is_active;

create table if not exists public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  email text,
  organization_role text
    check (organization_role is null or organization_role in ('owner_admin', 'member')),
  project_role text
    check (
      project_role is null
      or project_role in ('project_manager', 'site_supervisor', 'worker', 'finance')
    ),
  invitation_type text not null check (invitation_type in ('email', 'code')),
  code_hash bytea not null unique,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id),
  check (
    (organization_role is not null and project_role is null and project_id is null)
    or (organization_role is null and project_role is not null and project_id is not null)
  ),
  check (
    (invitation_type = 'email' and email is not null and btrim(email) <> '')
    or (invitation_type = 'code' and email is null)
  )
);

create index if not exists organization_invitations_pending_idx
  on public.organization_invitations (organization_id, expires_at)
  where accepted_at is null;

create or replace function public.sync_profile_from_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, email, display_name, updated_at)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'BuildMaster user'
    ),
    now()
  )
  on conflict (user_id) do update
  set email = excluded.email,
      display_name = case
        when public.profiles.display_name = ''
          then excluded.display_name
        else public.profiles.display_name
      end,
      updated_at = now();

  return new;
end;
$$;

drop trigger if exists sync_profile_from_auth_user on auth.users;
create trigger sync_profile_from_auth_user
  after insert or update on auth.users
  for each row execute function public.sync_profile_from_auth_user();

insert into public.profiles (user_id, email, display_name)
select
  users.id,
  lower(coalesce(users.email, '')),
  coalesce(
    nullif(btrim(users.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(users.email, ''), '@', 1), ''),
    'BuildMaster user'
  )
from auth.users as users
on conflict (user_id) do nothing;

alter table public.projects
  add column if not exists organization_id uuid;

insert into public.organizations (id, name, created_by)
select
  projects.pronari_id,
  'BuildMaster company',
  projects.pronari_id
from public.projects
where projects.pronari_id is not null
group by projects.pronari_id
on conflict (id) do nothing;

insert into public.organization_memberships (
  organization_id,
  user_id,
  role,
  is_default
)
select organizations.id, organizations.created_by, 'owner_admin', true
from public.organizations
where exists (
  select 1
  from public.projects
  where projects.pronari_id = organizations.created_by
)
on conflict (organization_id, user_id) do update
set role = 'owner_admin',
    is_active = true,
    is_default = true;

update public.projects
set organization_id = pronari_id
where organization_id is null;

do $$
begin
  if exists (
    select 1 from public.projects where organization_id is null
  ) then
    raise exception 'Every existing project must have an organization before enabling membership access.';
  end if;
end
$$;

alter table public.projects
  alter column organization_id set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'projects_organization_id_fkey'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_organization_id_fkey
      foreign key (organization_id)
      references public.organizations(id);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'projects_id_organization_id_key'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_id_organization_id_key
      unique (id, organization_id);
  end if;
end
$$;

alter table public.organization_invitations
  add constraint organization_invitations_project_org_fkey
  foreign key (project_id, organization_id)
  references public.projects (id, organization_id)
  on delete cascade;

create or replace function public.current_organization_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_membership_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  select count(*)
    into v_membership_count
    from public.organization_memberships
    where user_id = auth.uid()
      and is_active;

  if v_membership_count = 0 then
    raise exception 'Join or create a company before creating projects.';
  end if;

  if v_membership_count = 1 then
    select organization_id
      into v_organization_id
      from public.organization_memberships
      where user_id = auth.uid()
        and is_active;
    return v_organization_id;
  end if;

  select organization_id
    into v_organization_id
    from public.organization_memberships
    where user_id = auth.uid()
      and is_active
      and is_default;

  if v_organization_id is null then
    raise exception 'Choose a default company before creating projects.';
  end if;

  return v_organization_id;
end;
$$;

alter table public.projects
  alter column organization_id set default public.current_organization_id();

create or replace function public.is_organization_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships
    where organization_id = p_organization_id
      and user_id = auth.uid()
      and is_active
  );
$$;

create or replace function public.is_organization_admin(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships
    where organization_id = p_organization_id
      and user_id = auth.uid()
      and role = 'owner_admin'
      and is_active
  );
$$;

create or replace function public.can_access_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects
    join public.organization_memberships
      on organization_memberships.organization_id = projects.organization_id
    where projects.id = p_project_id
      and organization_memberships.user_id = auth.uid()
      and organization_memberships.is_active
      and (
        organization_memberships.role = 'owner_admin'
        or exists (
          select 1
          from public.project_memberships
          where project_memberships.project_id = projects.id
            and project_memberships.user_id = auth.uid()
            and project_memberships.is_active
        )
      )
  );
$$;

create or replace function public.has_project_role(
  p_project_id uuid,
  p_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects
    join public.organization_memberships
      on organization_memberships.organization_id = projects.organization_id
    where projects.id = p_project_id
      and organization_memberships.user_id = auth.uid()
      and organization_memberships.is_active
      and (
        organization_memberships.role = 'owner_admin'
        or exists (
          select 1
          from public.project_memberships
          where project_memberships.project_id = projects.id
            and project_memberships.user_id = auth.uid()
            and project_memberships.is_active
            and project_memberships.role = any(p_roles)
        )
      )
  );
$$;

create or replace function public.get_project_financials(p_project_ids uuid[])
returns table (
  project_id uuid,
  budget numeric,
  expenses numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select projects.id, projects.budget, projects.expenses
  from public.projects
  where projects.id = any(coalesce(p_project_ids, '{}'::uuid[]))
    and public.can_access_project(projects.id)
    and public.has_project_role(
      projects.id,
      array['project_manager', 'finance']::text[]
    );
$$;

create or replace function public.create_daily_report(
  p_project_id uuid,
  p_report_date date,
  p_work_description text,
  p_progress_percent integer,
  p_expenses numeric,
  p_issues text,
  p_photo_paths text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_id uuid;
  v_organization_id uuid;
  v_photo_path text;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to create a daily report.';
  end if;

  if p_report_date is null
    or p_work_description is null
    or char_length(btrim(p_work_description)) not between 1 and 5000
    or (p_progress_percent is not null
      and p_progress_percent not between 0 and 100)
    or p_expenses is null
    or p_expenses < 0
    or p_expenses >= 10000000000
    or (p_issues is not null and char_length(p_issues) > 5000) then
    raise exception 'Daily report fields are invalid.';
  end if;

  if cardinality(coalesce(p_photo_paths, '{}'::text[])) > 5 then
    raise exception 'A daily report can contain at most five photos.';
  end if;

  select organization_id
    into v_organization_id
    from public.projects
    where id = p_project_id
    for update;

  if not found
    or (
      not public.is_organization_admin(v_organization_id)
      and not public.has_project_role(
        p_project_id,
        array['project_manager', 'site_supervisor', 'worker']::text[]
      )
    ) then
    raise exception 'The project was not found or is not accessible.';
  end if;

  foreach v_photo_path in array coalesce(p_photo_paths, '{}'::text[]) loop
    if v_photo_path is null
      or left(
        v_photo_path,
        char_length(auth.uid()::text || '/' || p_project_id::text || '/')
      ) <> (auth.uid()::text || '/' || p_project_id::text || '/')
      or char_length(v_photo_path) <= char_length(
        auth.uid()::text || '/' || p_project_id::text || '/'
      ) then
      raise exception 'A report photo path does not belong to this project.';
    end if;
  end loop;

  insert into public.daily_reports (
    project_id,
    author_id,
    report_date,
    work_description,
    progress_percent,
    expenses,
    issues,
    photo_paths
  )
  values (
    p_project_id,
    auth.uid(),
    p_report_date,
    btrim(p_work_description),
    p_progress_percent,
    p_expenses,
    nullif(btrim(p_issues), ''),
    coalesce(p_photo_paths, '{}'::text[])
  )
  returning id into v_report_id;

  update public.projects
    set expenses = projects.expenses + p_expenses,
        progress = case
          when p_progress_percent is not null
            and not exists (
              select 1
              from public.daily_reports later_report
              where later_report.project_id = p_project_id
                and later_report.report_date > p_report_date
            )
            then p_progress_percent
          else projects.progress
        end
    where projects.id = p_project_id
      and projects.organization_id = v_organization_id;

  return v_report_id;
end;
$$;

create or replace function public.create_organization(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  if p_name is null or char_length(btrim(p_name)) not between 1 and 160 then
    raise exception 'Company name must contain between 1 and 160 characters.';
  end if;

  insert into public.organizations (name, created_by)
  values (btrim(p_name), auth.uid())
  returning id into v_organization_id;

  insert into public.organization_memberships (
    organization_id,
    user_id,
    role,
    is_default
  )
  values (
    v_organization_id,
    auth.uid(),
    'owner_admin',
    not exists (
      select 1
      from public.organization_memberships
      where user_id = auth.uid()
        and is_default
    )
  );

  return v_organization_id;
end;
$$;

create or replace function public.get_my_organizations()
returns table (
  organization_id uuid,
  organization_name text,
  organization_role text,
  is_default boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    organizations.id,
    organizations.name,
    organization_memberships.role,
    organization_memberships.is_default
  from public.organization_memberships
  join public.organizations
    on organizations.id = organization_memberships.organization_id
  where organization_memberships.user_id = auth.uid()
    and organization_memberships.is_active
  order by organization_memberships.is_default desc, organizations.name;
$$;

create or replace function public.set_default_organization(p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1
    from public.organization_memberships
    where organization_id = p_organization_id
      and user_id = auth.uid()
      and is_active
  ) then
    raise exception 'You are not an active member of this company.';
  end if;

  update public.organization_memberships
    set is_default = (organization_id = p_organization_id)
    where user_id = auth.uid()
      and is_active;
end;
$$;

create or replace function public.get_organization_members(
  p_organization_id uuid,
  p_project_id uuid default null
)
returns table (
  user_id uuid,
  display_name text,
  email text,
  organization_role text,
  project_role text,
  project_member_active boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_is_admin boolean;
begin
  v_is_admin := public.is_organization_admin(p_organization_id);

  if p_project_id is null and not v_is_admin then
    raise exception 'Only a company admin can list all company members.';
  end if;

  if p_project_id is not null then
    if not exists (
      select 1
      from public.projects
      where id = p_project_id
        and organization_id = p_organization_id
    ) then
      raise exception 'The project does not belong to this company.';
    end if;

    if not v_is_admin
      and not public.has_project_role(
        p_project_id,
        array['project_manager']::text[]
      ) then
      raise exception 'Only a company admin or project manager can list project members.';
    end if;
  end if;

  return query
  select
    memberships.user_id,
    profiles.display_name,
    case when v_is_admin then profiles.email else null end,
    memberships.role,
    project_memberships.role,
    project_memberships.is_active
  from public.organization_memberships memberships
  join public.profiles
    on profiles.user_id = memberships.user_id
  left join public.project_memberships
    on project_memberships.user_id = memberships.user_id
    and project_memberships.project_id = p_project_id
  where memberships.organization_id = p_organization_id
    and memberships.is_active
  order by memberships.role, profiles.display_name;
end;
$$;

create or replace function public.assign_project_member(
  p_project_id uuid,
  p_user_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
begin
  select organization_id
    into v_organization_id
    from public.projects
    where id = p_project_id;

  if v_organization_id is null then
    raise exception 'Project was not found.';
  end if;

  if not public.is_organization_admin(v_organization_id)
    and not public.has_project_role(p_project_id, array['project_manager']::text[]) then
    raise exception 'Only an organization admin or assigned project manager can assign project members.';
  end if;

  if p_role not in ('project_manager', 'site_supervisor', 'worker', 'finance') then
    raise exception 'The requested project role is invalid.';
  end if;

  if not exists (
    select 1
    from public.organization_memberships
    where organization_id = v_organization_id
      and user_id = p_user_id
      and is_active
  ) then
    raise exception 'The user must be an active member of the company first.';
  end if;

  insert into public.project_memberships (
    project_id,
    user_id,
    role,
    assigned_by,
    is_active
  )
  values (
    p_project_id,
    p_user_id,
    p_role,
    auth.uid(),
    true
  )
  on conflict (project_id, user_id) do update
  set role = excluded.role,
      assigned_by = excluded.assigned_by,
      is_active = true;
end;
$$;

create or replace function public.create_company_invitation(
  p_organization_id uuid,
  p_project_id uuid,
  p_email text,
  p_organization_role text,
  p_project_role text,
  p_invitation_type text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if auth.uid() is null
    or not public.is_organization_admin(p_organization_id) then
    raise exception 'Only a company admin can create invitations.';
  end if;

  if p_invitation_type not in ('email', 'code') then
    raise exception 'Invitation type must be email or code.';
  end if;

  if p_organization_role not in ('owner_admin', 'member')
    and p_project_role not in (
      'project_manager',
      'site_supervisor',
      'worker',
      'finance'
    ) then
    raise exception 'Choose a valid company or project role.';
  end if;

  if p_organization_role is not null
    and p_organization_role not in ('owner_admin', 'member') then
    raise exception 'The company role is invalid.';
  end if;

  if p_project_role is not null
    and p_project_role not in (
      'project_manager',
      'site_supervisor',
      'worker',
      'finance'
    ) then
    raise exception 'The project role is invalid.';
  end if;

  if (p_organization_role is null) = (p_project_role is null) then
    raise exception 'Choose exactly one company role or project role.';
  end if;

  if p_project_role is not null and not exists (
    select 1
    from public.projects
    where id = p_project_id
      and organization_id = p_organization_id
  ) then
    raise exception 'The selected project does not belong to this company.';
  end if;

  if p_invitation_type = 'email'
    and (p_email is null or btrim(p_email) = '') then
    raise exception 'An email address is required for an email invitation.';
  end if;

  if p_invitation_type = 'code' and p_email is not null then
    raise exception 'A reusable invitation code must not be bound to an email.';
  end if;

  v_code := replace(gen_random_uuid()::text, '-', '')
    || replace(gen_random_uuid()::text, '-', '');

  insert into public.organization_invitations (
    organization_id,
    project_id,
    email,
    organization_role,
    project_role,
    invitation_type,
    code_hash,
    created_by,
    expires_at
  )
  values (
    p_organization_id,
    p_project_id,
    case when p_email is null then null else lower(btrim(p_email)) end,
    p_organization_role,
    p_project_role,
    p_invitation_type,
    extensions.digest(convert_to(v_code, 'UTF8'), 'sha256'),
    auth.uid(),
    now() + interval '7 days'
  );

  return v_code;
end;
$$;

create or replace function public.accept_company_invitation(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.organization_invitations%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sign in before accepting a company invitation.';
  end if;

  if p_code is null or btrim(p_code) = '' then
    raise exception 'An invitation code is required.';
  end if;

  select *
    into v_invitation
    from public.organization_invitations
    where code_hash = extensions.digest(
      convert_to(btrim(p_code), 'UTF8'),
      'sha256'
    )
      and accepted_at is null
      and expires_at > now()
    for update;

  if not found then
    raise exception 'The invitation is invalid, expired, or already used.';
  end if;

  if v_invitation.email is not null
    and lower(v_invitation.email) <> lower(coalesce(auth.jwt() ->> 'email', '')) then
    raise exception 'This invitation belongs to a different email address.';
  end if;

  insert into public.organization_memberships (
    organization_id,
    user_id,
    role,
    is_active,
    is_default
  )
  values (
    v_invitation.organization_id,
    auth.uid(),
    coalesce(v_invitation.organization_role, 'member'),
    true,
    not exists (
      select 1
      from public.organization_memberships
      where user_id = auth.uid()
        and is_default
    )
  )
  on conflict (organization_id, user_id) do update
  set role = case
        when excluded.role = 'owner_admin' then 'owner_admin'
        else public.organization_memberships.role
      end,
      is_active = true;

  if v_invitation.project_role is not null then
    insert into public.project_memberships (
      project_id,
      user_id,
      role,
      assigned_by,
      is_active
    )
    values (
      v_invitation.project_id,
      auth.uid(),
      v_invitation.project_role,
      v_invitation.created_by,
      true
    )
    on conflict (project_id, user_id) do update
    set role = excluded.role,
        assigned_by = excluded.assigned_by,
        is_active = true;
  end if;

  update public.organization_invitations
    set accepted_at = now(),
        accepted_by = auth.uid()
    where id = v_invitation.id;

  return v_invitation.organization_id;
end;
$$;

create or replace function public.cancel_company_invitation(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
begin
  select organization_id
    into v_organization_id
    from public.organization_invitations
    where code_hash = extensions.digest(
      convert_to(btrim(p_code), 'UTF8'),
      'sha256'
    )
      and accepted_at is null
    for update;

  if v_organization_id is null
    or not public.is_organization_admin(v_organization_id) then
    raise exception 'The invitation was not found or cannot be cancelled.';
  end if;

  update public.organization_invitations
    set expires_at = now()
    where code_hash = extensions.digest(
      convert_to(btrim(p_code), 'UTF8'),
      'sha256'
    )
      and accepted_at is null;
end;
$$;

alter table public.organizations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.project_memberships enable row level security;
alter table public.organization_invitations enable row level security;
alter table public.profiles enable row level security;

drop policy if exists "Public can read demo projects" on public.projects;
drop policy if exists "Public can add demo projects" on public.projects;
drop policy if exists authenticated_select_own_projects on public.projects;
drop policy if exists authenticated_insert_own_projects on public.projects;
drop policy if exists authenticated_update_own_projects on public.projects;

create policy projects_select_accessible_members
  on public.projects
  for select
  to authenticated
  using (public.can_access_project(id));

create policy projects_insert_company_admin
  on public.projects
  for insert
  to authenticated
  with check (public.is_organization_admin(organization_id));

create policy projects_update_admins_and_project_managers
  on public.projects
  for update
  to authenticated
  using (
    public.is_organization_admin(organization_id)
    or public.has_project_role(id, array['project_manager']::text[])
  )
  with check (
    public.is_organization_admin(organization_id)
    or public.has_project_role(id, array['project_manager']::text[])
  );

revoke select on table public.projects from authenticated;
grant select (
  id,
  name,
  location,
  description,
  status,
  progress,
  created_at,
  pronari_id,
  organization_id
) on table public.projects to authenticated;

revoke update on table public.projects from authenticated;
grant update (
  name,
  location,
  description,
  status,
  progress
) on table public.projects to authenticated;

drop policy if exists daily_reports_select_owned_projects
  on public.daily_reports;
create policy daily_reports_select_assigned_project_members
  on public.daily_reports
  for select
  to authenticated
  using (
    public.has_project_role(
      project_id,
      array['project_manager', 'site_supervisor', 'worker']::text[]
    )
  );

drop policy if exists daily_report_photos_select_owned_projects
  on storage.objects;
create policy daily_report_photos_select_assigned_projects
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'daily-report-photos'
    and public.has_project_role(
      ((storage.foldername(objects.name))[2])::uuid,
      array['project_manager', 'site_supervisor', 'worker']::text[]
    )
  );

drop policy if exists daily_report_photos_insert_owned_projects
  on storage.objects;
create policy daily_report_photos_insert_assigned_projects
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'daily-report-photos'
    and (storage.foldername(objects.name))[1] = auth.uid()::text
    and public.has_project_role(
      ((storage.foldername(objects.name))[2])::uuid,
      array['project_manager', 'site_supervisor', 'worker']::text[]
    )
  );

drop policy if exists daily_report_photos_delete_owned_projects
  on storage.objects;
create policy daily_report_photos_delete_assigned_projects
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'daily-report-photos'
    and (storage.foldername(objects.name))[1] = auth.uid()::text
    and public.has_project_role(
      ((storage.foldername(objects.name))[2])::uuid,
      array['project_manager', 'site_supervisor', 'worker']::text[]
    )
  );

drop policy if exists organizations_select_members on public.organizations;
create policy organizations_select_members
  on public.organizations
  for select
  to authenticated
  using (public.is_organization_member(id));

drop policy if exists organization_memberships_select_members
  on public.organization_memberships;
create policy organization_memberships_select_members
  on public.organization_memberships
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_organization_admin(organization_id)
  );

drop policy if exists project_memberships_select_members
  on public.project_memberships;
create policy project_memberships_select_members
  on public.project_memberships
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_organization_admin(
      (select projects.organization_id
       from public.projects
       where projects.id = project_memberships.project_id)
    )
    or public.has_project_role(
      project_id,
      array['project_manager']::text[]
    )
  );

drop policy if exists organization_invitations_select_admins
  on public.organization_invitations;
create policy organization_invitations_select_admins
  on public.organization_invitations
  for select
  to authenticated
  using (public.is_organization_admin(organization_id));

drop policy if exists profiles_select_teammates on public.profiles;
create policy profiles_select_teammates
  on public.profiles
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1
      from public.organization_memberships current_membership
      join public.organization_memberships profile_membership
        on profile_membership.organization_id = current_membership.organization_id
      where current_membership.user_id = auth.uid()
        and current_membership.is_active
        and current_membership.role = 'owner_admin'
        and profile_membership.user_id = profiles.user_id
        and profile_membership.is_active
    )
    or exists (
      select 1
      from public.project_memberships current_project
      join public.project_memberships profile_project
        on profile_project.project_id = current_project.project_id
      where current_project.user_id = auth.uid()
        and current_project.is_active
        and profile_project.user_id = profiles.user_id
        and profile_project.is_active
    )
  );

revoke all privileges on table public.organizations
  from anon, public;
revoke all privileges on table public.organization_memberships
  from anon, public;
revoke all privileges on table public.project_memberships
  from anon, public;
revoke all privileges on table public.organization_invitations
  from anon, authenticated, public;
revoke all privileges on table public.profiles
  from anon, authenticated, public;

grant select on table public.organizations to authenticated;
grant select on table public.organization_memberships to authenticated;
grant select on table public.project_memberships to authenticated;
grant select (
  id,
  organization_id,
  project_id,
  email,
  organization_role,
  project_role,
  invitation_type,
  created_by,
  created_at,
  expires_at,
  accepted_at,
  accepted_by
) on table public.organization_invitations to authenticated;
grant select (
  user_id,
  display_name,
  created_at,
  updated_at
) on table public.profiles to authenticated;
grant update (display_name) on table public.profiles to authenticated;

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self
  on public.profiles
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all privileges on function public.current_organization_id()
  from public, anon;
revoke all privileges on function public.is_organization_member(uuid)
  from public, anon;
revoke all privileges on function public.is_organization_admin(uuid)
  from public, anon;
revoke all privileges on function public.can_access_project(uuid)
  from public, anon;
revoke all privileges on function public.has_project_role(uuid, text[])
  from public, anon;
revoke all privileges on function public.get_project_financials(uuid[])
  from public, anon;
revoke all privileges on function public.create_organization(text)
  from public, anon;
revoke all privileges on function public.get_my_organizations()
  from public, anon;
revoke all privileges on function public.set_default_organization(uuid)
  from public, anon;
revoke all privileges on function public.get_organization_members(uuid, uuid)
  from public, anon;
revoke all privileges on function public.assign_project_member(uuid, uuid, text)
  from public, anon;
revoke all privileges on function public.create_company_invitation(
  uuid, uuid, text, text, text, text
) from public, anon;
revoke all privileges on function public.accept_company_invitation(text)
  from public, anon;
revoke all privileges on function public.cancel_company_invitation(text)
  from public, anon;
revoke all privileges on function public.sync_profile_from_auth_user()
  from public, anon;
revoke all privileges on function public.create_daily_report(
  uuid, date, text, integer, numeric, text, text[]
) from public, anon;

grant execute on function public.current_organization_id()
  to authenticated;
grant execute on function public.is_organization_member(uuid)
  to authenticated;
grant execute on function public.is_organization_admin(uuid)
  to authenticated;
grant execute on function public.can_access_project(uuid)
  to authenticated;
grant execute on function public.has_project_role(uuid, text[])
  to authenticated;
grant execute on function public.get_project_financials(uuid[])
  to authenticated;
grant execute on function public.create_organization(text)
  to authenticated;
grant execute on function public.get_my_organizations()
  to authenticated;
grant execute on function public.set_default_organization(uuid)
  to authenticated;
grant execute on function public.get_organization_members(uuid, uuid)
  to authenticated;
grant execute on function public.assign_project_member(uuid, uuid, text)
  to authenticated;
grant execute on function public.create_company_invitation(
  uuid, uuid, text, text, text, text
) to authenticated;
grant execute on function public.accept_company_invitation(text)
  to authenticated;
grant execute on function public.cancel_company_invitation(text)
  to authenticated;
grant execute on function public.create_daily_report(
  uuid, date, text, integer, numeric, text, text[]
) to authenticated;
