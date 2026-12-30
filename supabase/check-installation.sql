-- Read-only check for the BuildMaster project. No account or project content is returned.
with expected(rel) as (
  values ('projects'),('daily_reports'),('profiles'),('organizations'),
    ('organization_memberships'),('project_memberships'),('organization_invitations'),
    ('project_expenses'),('project_expense_events'),('report_locations'),('push_devices'),('push_events')
), relations as (
  select e.rel,c.oid,c.relrowsecurity
  from expected e left join pg_class c on c.oid = to_regclass('public.' || e.rel)
), api(signature) as (
  values ('get_my_organizations()'), ('create_organization(text)'), ('set_default_organization(uuid)'),
    ('rename_company(uuid,text)'), ('register_employee(uuid,uuid,text,text,text)'),
    ('create_employee_code(uuid,uuid,text,text,text)'),
    ('get_organization_members(uuid,uuid)'), ('is_company_founder(uuid)'),
    ('assign_project_member(uuid,uuid,text)'), ('manage_company_member(uuid,uuid,text,uuid)'),
    ('revoke_invitation(uuid)'), ('accept_company_invitation(text)'), ('cancel_company_invitation(text)'),
    ('add_project(uuid,text,text,text,text,integer,numeric,boolean)'),
    ('project_summary(uuid[])'), ('project_contributors(uuid,uuid[])'),
    ('archive_project(uuid,boolean)'),('transfer_founder(uuid,uuid)'),('can_close_account()'),('set_push_device(text,boolean)'),
    ('submit_report_draft(uuid,uuid,date,text,integer,text,text[],double precision,double precision,double precision)'),
    ('set_report_location_required(uuid,boolean)'),
    ('create_daily_report(uuid,date,text,integer,text,text[],double precision,double precision,double precision)'),
    ('get_project_financials(uuid[])'), ('get_project_expense_permissions(uuid)'),
    ('create_project_expense(uuid,date,numeric,text,text,text,boolean,text)'),
    ('review_project_expense(uuid,text,text)')
), functions as (
  select signature, to_regprocedure('public.' || signature) as oid from api
)
select
  (select count(*) from public.projects) as projects,
  (select count(*) from public.daily_reports) as reports,
  (select count(*) from public.projects where pronari_id is null) as unowned_projects,
  (select count(*) from storage.objects where bucket_id='daily-report-photos') as stored_files,
  exists(select from storage.buckets where id='daily-report-photos' and not public
    and allowed_mime_types=array['image/jpeg']::text[] and file_size_limit=8388608) as private_jpeg_bucket,
  (select array_agg(rel order by rel) from relations where oid is null) as missing_tables,
  (select array_agg(rel order by rel) from relations where not relrowsecurity) as tables_without_rls,
  (select array_agg(rel order by rel) from relations where
    has_any_column_privilege('anon',oid,'select,insert,update') or has_table_privilege('anon',oid,'delete')) as anonymous_tables,
  (select array_agg(signature order by signature) from functions where oid is null
    or not has_function_privilege('authenticated',oid,'execute')
    or has_function_privilege('anon',oid,'execute')) as missing_or_misconfigured_functions,
  (select array_agg(policyname order by policyname) from pg_policies
    where schemaname='storage' and tablename='objects') as storage_policies,
  (select array_agg(policyname order by policyname) from pg_policies
    where schemaname='public' and tablename in ('projects','daily_reports')) as project_policies;
