-- Company administration and project access. Preserve existing companies and reports.
alter table public.projects add column require_report_location boolean not null default false;
grant select (is_demo, require_report_location) on public.projects to authenticated;

-- Switching directly with a single UPDATE can hit the partial unique index.
create or replace function public.set_default_organization(p_organization_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  update public.organization_memberships set is_default = false
    where user_id = auth.uid() and is_default;
  update public.organization_memberships set is_default = true
    where user_id = auth.uid() and organization_id = p_organization_id and is_active;
  if not found then raise exception 'Inactive membership'; end if;
end;
$$;

-- The founder is the only person who can delegate full company administration.
create function public.is_company_founder(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select from public.organizations where id = p_org and created_by = auth.uid())
    and public.is_organization_admin(p_org);
$$;

create function public.guard_admin_invitation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null and (new.organization_role = 'owner_admin' or new.project_role <> 'worker')
    then raise exception 'An email is required for privileged roles'; end if;
  if new.organization_role = 'owner_admin' and not public.is_company_founder(new.organization_id)
    then raise exception 'Founder required'; end if;
  return new;
end;
$$;
create trigger guard_admin_invitation before insert on public.organization_invitations
  for each row execute function public.guard_admin_invitation();

create function public.revoke_invitation(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.organization_invitations set expires_at = now()
  where id = p_id and accepted_at is null and expires_at > now()
    and public.is_organization_admin(organization_id);
  if not found then raise exception 'Invitation unavailable'; end if;
end;
$$;

create function public.manage_company_member(p_org uuid, p_user uuid, p_action text, p_project uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  old_role text;
begin
  if not public.is_organization_admin(p_org) or p_user = auth.uid()
    or exists(select from public.organizations where id = p_org and created_by = p_user)
    then raise exception 'Protected membership'; end if;
  select role into old_role from public.organization_memberships
    where organization_id = p_org and user_id = p_user and is_active for update;
  if not found then raise exception 'Inactive membership'; end if;
  if (old_role = 'owner_admin' or p_action in ('owner_admin','member'))
    and not public.is_company_founder(p_org) then raise exception 'Founder required'; end if;
  if p_action = 'unassign' then
    delete from public.project_memberships pm using public.projects p
      where p.id = p_project and p.organization_id = p_org and pm.project_id = p.id and pm.user_id = p_user;
    if not found then raise exception 'Project membership unavailable'; end if;
    return;
  elsif p_action = 'remove' then
    delete from public.project_memberships pm using public.projects p
      where p.organization_id = p_org and pm.project_id = p.id and pm.user_id = p_user;
    update public.organization_memberships set is_active = false, is_default = false, role = 'member'
      where organization_id = p_org and user_id = p_user;
  elsif p_action in ('owner_admin','member') then
    update public.organization_memberships set role = p_action
      where organization_id = p_org and user_id = p_user;
  else raise exception 'Invalid action';
  end if;
  if p_action <> 'owner_admin' then
    update public.organization_invitations set expires_at = now()
      where organization_id = p_org and accepted_at is null and expires_at > now()
        and (created_by = p_user or email = (select email from public.profiles where user_id = p_user));
  end if;
end;
$$;

-- Project creation is atomic. The client specifies its displayed company, never the owner.
revoke insert on public.projects from authenticated;
create function public.add_project(p_org uuid, p_name text, p_location text, p_description text,
  p_status text, p_progress integer, p_budget numeric, p_require_location boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  project uuid;
begin
  if not public.is_organization_admin(p_org) then raise exception 'Admin required'; end if;
  if char_length(btrim(p_name)) not between 1 and 160 or char_length(p_location) > 240
    or char_length(p_description) > 3000 or p_budget >= 10000000000 or p_budget <> round(p_budget,2)
    then raise exception 'Invalid project'; end if;
  insert into public.projects(organization_id,name,location,description,status,progress,budget,require_report_location)
    values(p_org,btrim(p_name),p_location,p_description,p_status,p_progress,p_budget,p_require_location)
    returning id into project;
  return project;
end;
$$;

create function public.set_report_location_required(p_project uuid,p_required boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.projects set require_report_location = p_required
  where id = p_project and public.is_organization_admin(organization_id);
  if not found then raise exception 'Admin required'; end if;
end;
$$;

create function public.project_summary(p_ids uuid[])
returns table(project_id uuid, my_role text, last_report date, report_count bigint)
language sql stable security definer set search_path = '' as $$
  select p.id, case when public.is_organization_admin(p.organization_id) then 'owner_admin' else pm.role end,
    r.last_date, r.total
  from public.projects p
  left join public.project_memberships pm on pm.project_id = p.id and pm.user_id = auth.uid() and pm.is_active
  left join lateral (
    select max(d.report_date) as last_date, count(*) as total from public.daily_reports d where d.project_id = p.id
  ) r on public.has_project_role(p.id,array['project_manager','site_supervisor','worker'])
  where p.id = any(p_ids) and public.can_access_project(p.id);
$$;

-- Separate table so GPS is never exposed by a normal project report query.
create table public.report_locations(
  report_id uuid primary key references public.daily_reports(id) on delete cascade,
  latitude double precision not null check(latitude between -90 and 90),
  longitude double precision not null check(longitude between -180 and 180),
  accuracy_m double precision check(accuracy_m between 0 and 1000000)
);
alter table public.report_locations enable row level security;
revoke all on public.report_locations from public,anon,authenticated;
grant select on public.report_locations to authenticated;
create policy report_location_read on public.report_locations for select to authenticated using (
  exists(select from public.daily_reports d join public.projects p on p.id = d.project_id
    where d.id = report_id and (d.author_id = auth.uid() or public.is_organization_admin(p.organization_id)))
);

-- Preserve historical expenses, but only the ledger can add new costs.
revoke select on public.daily_reports from authenticated;
grant select(id,project_id,author_id,report_date,work_description,progress_percent,issues,photo_paths,created_at)
  on public.daily_reports to authenticated;
drop function public.create_daily_report(uuid,date,text,integer,numeric,text,text[]);
create function public.create_daily_report(p_project_id uuid, p_report_date date, p_work_description text,
  p_progress_percent integer, p_issues text, p_photo_paths text[], p_lat double precision,
  p_lng double precision, p_accuracy double precision)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  needs_pin boolean;
  result uuid;
  path text;
begin
  select require_report_location into needs_pin from public.projects where id = p_project_id
    and public.has_project_role(id,array['project_manager','site_supervisor','worker']) for update;
  if not found then raise exception 'Project unavailable'; end if;
  if p_report_date > (now() at time zone 'Pacific/Kiritimati')::date then raise exception 'Invalid date'; end if;
  if needs_pin and (p_lat is null or p_lng is null) then raise exception 'Location required'; end if;
  if not needs_pin and (p_lat is not null or p_lng is not null or p_accuracy is not null)
    then raise exception 'Location disabled'; end if;
  if cardinality(p_photo_paths) > 5 then raise exception 'Too many photos'; end if;
  foreach path in array coalesce(p_photo_paths,'{}') loop
    if path !~ ('^' || auth.uid()::text || '/' || p_project_id::text || '/[A-Za-z0-9_-]+[.]jpg$')
      or not exists(select from storage.objects where bucket_id = 'daily-report-photos' and name = path)
      then raise exception 'Missing photo'; end if;
  end loop;
  insert into public.daily_reports(project_id,report_date,work_description,progress_percent,issues,photo_paths)
    values(p_project_id,p_report_date,btrim(p_work_description),p_progress_percent,
      nullif(btrim(p_issues),''),coalesce(p_photo_paths,'{}')) returning id into result;
  if needs_pin then
    insert into public.report_locations values(result,p_lat,p_lng,p_accuracy);
  end if;
  if p_progress_percent is not null and not exists(
    select from public.daily_reports where project_id = p_project_id and progress_percent is not null
      and report_date > p_report_date
  ) then
    update public.projects set progress = p_progress_percent where id = p_project_id;
  end if;
  return result;
end;
$$;

-- A failed network response must not allow cleanup to delete committed evidence.
create function public.can_discard_upload(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select split_part(p_path,'/',1) = auth.uid()::text
    and not exists(select from public.daily_reports where photo_paths @> array[p_path])
    and not exists(select from public.project_expenses where receipt_path = p_path);
$$;
create policy preserve_report_assets on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'daily-report-photos' or public.can_discard_upload(name));

create policy active_receipt_access on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'daily-report-photos' or split_part(name,'/',3) <> 'expenses' or
    exists(select from public.projects p where p.id::text = split_part(name,'/',2)
      and public.has_project_role(p.id,array['site_supervisor','project_manager','finance'])));

-- Limit grants even on Supabase instances with permissive default table ACLs.
revoke insert,update,delete,truncate on public.daily_reports, public.project_expenses,
  public.project_expense_events,public.organization_memberships,public.project_memberships,
  public.organizations,public.organization_invitations from authenticated;

revoke all on function public.is_company_founder(uuid) from public,anon;
grant execute on function public.is_company_founder(uuid) to authenticated;
revoke all on function public.revoke_invitation(uuid) from public,anon;
grant execute on function public.revoke_invitation(uuid) to authenticated;
revoke all on function public.manage_company_member(uuid,uuid,text,uuid) from public,anon;
grant execute on function public.manage_company_member(uuid,uuid,text,uuid) to authenticated;
revoke all on function public.add_project(uuid,text,text,text,text,integer,numeric,boolean) from public,anon;
grant execute on function public.add_project(uuid,text,text,text,text,integer,numeric,boolean) to authenticated;
revoke all on function public.set_report_location_required(uuid,boolean) from public,anon;
grant execute on function public.set_report_location_required(uuid,boolean) to authenticated;
revoke all on function public.project_summary(uuid[]) from public,anon;
grant execute on function public.project_summary(uuid[]) to authenticated;
revoke all on function public.create_daily_report(uuid,date,text,integer,text,text[],double precision,double precision,double precision) from public,anon;
grant execute on function public.create_daily_report(uuid,date,text,integer,text,text[],double precision,double precision,double precision) to authenticated;
revoke all on function public.can_discard_upload(text) from public,anon;
grant execute on function public.can_discard_upload(text) to authenticated;
revoke all on function public.guard_admin_invitation() from public,anon,authenticated;
-- An invitation can double as a pending employee registration.
-- Keep the name company-specific rather than modifying the person's login.
alter table public.organization_invitations add column employee_name text
  check (char_length(btrim(employee_name)) between 1 and 100);
grant select(employee_name) on public.organization_invitations to authenticated;
create index organization_invitation_employee_idx on public.organization_invitations
  (organization_id, accepted_by, accepted_at desc) where employee_name is not null;

create function public.register_employee(p_org uuid,p_project uuid,p_name text,p_email text,p_role text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  code text;
  address text := nullif(lower(btrim(p_email)),'');
begin
  if (p_project is null) <> (p_role is null) then raise exception 'Invalid scope'; end if;
  if not public.is_organization_admin(p_org) then raise exception 'Admin required'; end if;
  if exists(select from public.organization_memberships m join public.profiles f on f.user_id=m.user_id
    where m.organization_id=p_org and m.is_active and f.email=address) then raise exception 'Already a member'; end if;
  code := public.create_company_invitation(p_org,p_project,address,
    case when p_project is null then 'member' end,p_role,case when address is null then 'code' else 'email' end);
  update public.organization_invitations set employee_name=nullif(btrim(p_name),'')
    where code_hash=extensions.digest(convert_to(code,'UTF8'),'sha256');
  return code;
end;
$$;
revoke all on function public.register_employee(uuid,uuid,text,text,text) from public,anon;
grant execute on function public.register_employee(uuid,uuid,text,text,text) to authenticated;

create or replace function public.get_organization_members(p_organization_id uuid,p_project_id uuid default null)
returns table(user_id uuid,display_name text,email text,organization_role text,project_role text,project_member_active boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_organization_admin(p_organization_id)
    or (p_project_id is not null and not exists(
      select from public.projects p where p.id=p_project_id and p.organization_id=p_organization_id))
    then raise exception 'Company access required'; end if;
  return query
    select m.user_id,coalesce(n.employee_name,f.display_name),f.email,m.role,pm.role,pm.is_active
    from public.organization_memberships m join public.profiles f on f.user_id=m.user_id
    left join public.project_memberships pm on pm.project_id=p_project_id and pm.user_id=m.user_id and pm.is_active
    left join lateral (
      select i.employee_name from public.organization_invitations i
      where i.organization_id=m.organization_id and i.accepted_by=m.user_id and i.employee_name is not null
      order by i.accepted_at desc limit 1
    ) n on true
    where m.organization_id=p_organization_id and m.is_active
    order by m.role,2;
end;
$$;

create or replace function public.assign_project_member(p_project_id uuid,p_user_id uuid,p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.projects p join public.organization_memberships m on m.organization_id=p.organization_id
    where p.id=p_project_id and public.is_organization_admin(p.organization_id)
      and m.user_id=p_user_id and m.is_active and m.role='member' for update of m;
  if not found then raise exception 'Check user and company'; end if;
  insert into public.project_memberships(project_id,user_id,role,assigned_by)
    values(p_project_id,p_user_id,p_role,auth.uid())
  on conflict(project_id,user_id) do update set role=excluded.role,assigned_by=excluded.assigned_by,is_active=true;
end;
$$;

create function public.rename_company(p_org uuid,p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.organizations set name=btrim(p_name) where id=p_org and public.is_company_founder(p_org);
  if not found then raise exception 'Founder required'; end if;
end;
$$;
revoke all on function public.rename_company(uuid,text) from public,anon;
grant execute on function public.rename_company(uuid,text) to authenticated;

-- Resolve names only for people referenced by records visible to the caller.
create function public.project_contributors(p_project uuid, p_users uuid[])
returns table(user_id uuid, display_name text)
language sql stable security definer set search_path = '' as $$
  select f.user_id, coalesce(n.employee_name, f.display_name)
  from public.projects p join public.profiles f on f.user_id = any(p_users)
  left join lateral (
    select i.employee_name from public.organization_invitations i
    where i.organization_id = p.organization_id and i.accepted_by = f.user_id and i.employee_name is not null
    order by i.accepted_at desc limit 1
  ) n on true
  where p.id=p_project and public.can_access_project(p.id) and (
    (public.has_project_role(p.id,array['project_manager','site_supervisor','worker']) and
      exists(select from public.daily_reports d where d.project_id=p.id and d.author_id=f.user_id))
    or exists(select from public.project_expenses e where e.project_id=p.id
      and f.user_id in (e.created_by,e.reviewed_by)
      and (public.has_project_role(p.id,array['project_manager','finance'])
        or (e.created_by=auth.uid() and public.has_project_role(p.id,array['site_supervisor']))))
  );
$$;
revoke all on function public.project_contributors(uuid,uuid[]) from public,anon;
grant execute on function public.project_contributors(uuid,uuid[]) to authenticated;
notify pgrst,'reload schema';
