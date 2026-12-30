-- Apply once after 20261223140000. No historical project or ledger rows are removed.
alter table public.projects add column archived_at timestamptz;
grant select(archived_at) on public.projects to authenticated;

create function public.archive_project(p_project uuid, p_archive boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.projects set archived_at = case when p_archive then now() end
  where id = p_project and public.is_organization_admin(organization_id)
    and p_archive is not null and (not p_archive or status = 'Completed');
  if not found then raise exception 'Completed project and admin required'; end if;
end;
$$;
revoke all on function public.archive_project(uuid,boolean) from public,anon;
grant execute on function public.archive_project(uuid,boolean) to authenticated;

create function public.require_active_site() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'projects' then
    if old.archived_at is not null and new.archived_at is not null then
      raise exception 'Archived project';
    end if;
  else
    perform 1 from public.projects where id = new.project_id and archived_at is null for share;
    if not found then raise exception 'Archived project'; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.require_active_site() from public,anon,authenticated;
create trigger archive_protect before update on public.projects
  for each row execute function public.require_active_site();
create trigger active_site before insert on public.daily_reports
  for each row execute function public.require_active_site();
create trigger active_site before insert on public.project_expenses
  for each row execute function public.require_active_site();

-- The same saved draft may be retried after a lost HTTP response.
alter table public.daily_reports add column mobile_draft_id uuid;
create unique index report_draft_once on public.daily_reports(author_id, mobile_draft_id)
  where mobile_draft_id is not null;
create function public.submit_report_draft(p_draft uuid, p_project_id uuid, p_report_date date,
  p_work_description text, p_progress_percent integer, p_issues text, p_photo_paths text[],
  p_lat double precision, p_lng double precision, p_accuracy double precision)
returns boolean language plpgsql security definer set search_path = '' as $$
declare report uuid;
begin
  if auth.uid() is null or p_draft is null or not public.has_project_role(p_project_id,
    array['project_manager','site_supervisor','worker']) then raise exception 'Access denied'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_draft::text,1));
  if exists(select from public.daily_reports where author_id = auth.uid() and mobile_draft_id=p_draft) then
    return false;
  end if;
  report := public.create_daily_report(p_project_id,p_report_date,p_work_description,p_progress_percent,
    p_issues,p_photo_paths,p_lat,p_lng,p_accuracy);
  update public.daily_reports set mobile_draft_id=p_draft where id=report;
  return true;
end;
$$;
revoke all on function public.submit_report_draft(uuid,uuid,date,text,integer,text,text[],double precision,double precision,double precision) from public,anon;
grant execute on function public.submit_report_draft(uuid,uuid,date,text,integer,text,text[],double precision,double precision,double precision) to authenticated;

-- Only a server worker can read device addresses. Clients may opt their device in or out.
create table public.push_devices (
  token text primary key check(token ~ '^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]{8,200}\]$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index push_devices_user on public.push_devices(user_id);
create table public.push_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  actor uuid not null references auth.users(id) on delete cascade,
  kind text not null check(kind in ('report','expense')),
  created_at timestamptz not null default now(),
  claimed_at timestamptz
);
alter table public.push_devices enable row level security;
alter table public.push_events enable row level security;
revoke all on public.push_devices,public.push_events from public,anon,authenticated;
create function public.set_push_device(p_token text,p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists(select from public.profiles where user_id=auth.uid())
    then raise exception 'Sign in required'; end if;
  if p_enabled then
    insert into public.push_devices(token,user_id) values(p_token,auth.uid())
      on conflict(token) do update set user_id=excluded.user_id,updated_at=now();
  else
    delete from public.push_devices where token=p_token and user_id=auth.uid();
  end if;
end;
$$;
revoke all on function public.set_push_device(text,boolean) from public,anon;
grant execute on function public.set_push_device(text,boolean) to authenticated;

create function public.queue_site_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='daily_reports' then
    insert into public.push_events(project_id,actor,kind) values(new.project_id,new.author_id,'report');
  else
    insert into public.push_events(project_id,actor,kind) values(new.project_id,new.created_by,'expense');
  end if;
  return new;
end;
$$;
revoke all on function public.queue_site_notification() from public,anon,authenticated;
create trigger report_notification after insert on public.daily_reports
  for each row execute function public.queue_site_notification();
create trigger expense_notification after insert on public.project_expenses
  for each row execute function public.queue_site_notification();

create function public.claim_push_event(p_event uuid)
returns table(device text,event_kind text) language sql security definer set search_path = '' as $$
  with event as (
    update public.push_events set claimed_at=now()
    where id=p_event and claimed_at is null and created_at > now()-interval '1 day'
    returning project_id,actor,kind
  )
  select d.token,e.kind from event e join public.projects p on p.id=e.project_id
    join public.organization_memberships m on m.organization_id=p.organization_id
    join public.push_devices d on d.user_id=m.user_id
    where m.is_active and m.role='owner_admin' and m.user_id<>e.actor;
$$;
revoke all on function public.claim_push_event(uuid) from public,anon,authenticated;
grant execute on function public.claim_push_event(uuid) to service_role;

-- Only a founder may hand ownership to another active administrator.
create function public.transfer_founder(p_org uuid,p_successor uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_company_founder(p_org) or p_successor=auth.uid() then raise exception 'Founder required'; end if;
  perform 1 from public.organization_memberships where organization_id=p_org and user_id=p_successor
    and is_active and role='owner_admin' for update;
  if not found then raise exception 'Active administrator required'; end if;
  update public.organizations set created_by=p_successor where id=p_org and created_by=auth.uid();
  if not found then raise exception 'Founder changed'; end if;
end;
$$;
revoke all on function public.transfer_founder(uuid,uuid) from public,anon;
grant execute on function public.transfer_founder(uuid,uuid) to authenticated;

create function public.can_close_account() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and not exists(
    select from public.organizations o join public.organization_memberships m on m.organization_id=o.id
    where o.created_by=auth.uid() and m.user_id<>auth.uid() and m.is_active
  );
$$;
revoke all on function public.can_close_account() from public,anon;
grant execute on function public.can_close_account() to authenticated;

-- Supabase Auth soft deletion keeps the author UUID referenced by the company's audit trail.
-- Run after sync_profile_from_auth_user, in the same transaction as the Auth change.
create function public.cleanup_closed_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select from public.organizations o join public.organization_memberships m on m.organization_id=o.id
    where o.created_by=new.id and m.user_id<>new.id and m.is_active)
    then raise exception 'Transfer company ownership first'; end if;
  delete from public.push_devices where user_id=new.id;
  delete from public.push_events where actor=new.id;
  delete from public.organization_invitations where accepted_by=new.id or (created_by=new.id and accepted_at is null)
    or lower(email)=lower(old.email) or organization_id in (select id from public.organizations where created_by=new.id);
  delete from public.report_locations where report_id in (select id from public.daily_reports where author_id=new.id);
  delete from public.project_memberships where user_id=new.id;
  delete from public.organization_memberships where user_id=new.id;
  delete from public.profiles where user_id=new.id;
  return new;
end;
$$;
revoke all on function public.cleanup_closed_account() from public,anon,authenticated;
create trigger z_cleanup_closed_account after update on auth.users
  for each row when (new.deleted_at is not null) execute function public.cleanup_closed_account();
notify pgrst,'reload schema';
