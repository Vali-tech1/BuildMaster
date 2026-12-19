-- Integration smoke test for hosted Supabase. Run the entire file together.
-- No real account is used and no email or storage operation is requested.
begin;
set local statement_timeout = '15s';
select set_config('bm.test_admin',gen_random_uuid()::text,true),
       set_config('bm.test_worker',gen_random_uuid()::text,true);
insert into auth.users(id,email,role,aud,raw_user_meta_data,created_at,updated_at)
  select id::uuid,id||'@example.invalid','authenticated','authenticated',
    jsonb_build_object('full_name','BuildMaster temporary integration test'),now(),now()
  from unnest(array[current_setting('bm.test_admin'),current_setting('bm.test_worker')]) id;
set local role authenticated;

do $test$
declare
  admin_id uuid := current_setting('bm.test_admin')::uuid;
  worker_id uuid := current_setting('bm.test_worker')::uuid;
  admin_claims text := json_build_object('sub',admin_id,'email',admin_id::text||'@example.invalid','role','authenticated')::text;
  worker_claims text := json_build_object('sub',worker_id,'email',worker_id::text||'@example.invalid','role','authenticated')::text;
  org uuid;
  site uuid;
  invite text;
  entry_id uuid;
  expense uuid;
  blocked boolean := false;
begin
  perform set_config('request.jwt.claims',admin_claims,true);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  if auth.uid() is distinct from admin_id then raise exception 'Invalid test context'; end if;
  org := public.create_organization('BuildMaster temporary integration test');
  perform public.set_default_organization(org);
  site := public.add_project(org,'Test',null,null,'In Progress',10,1200.00,true);
  invite := public.register_employee(org,site,'Test Worker',worker_id::text||'@example.invalid','worker');
  if not exists(select id,employee_name from public.organization_invitations where organization_id=org and accepted_at is null) then
    raise exception 'Expected pending invitation';
  end if;

  perform set_config('request.jwt.claims',worker_claims,true);
  perform set_config('request.jwt.claim.sub',worker_id::text,true);
  if exists(select id from public.projects) then raise exception 'Unexpected project access'; end if;
  if public.accept_company_invitation(invite) is distinct from org then raise exception 'Invitation failed'; end if;
  if (select count(id) from public.projects) <> 1 or
     not exists(select from public.project_summary(array[site]) where my_role='worker') or
     exists(select from public.get_project_financials(array[site])) then raise exception 'Worker permissions failed'; end if;
  begin
    perform public.create_daily_report(site,current_date,'Test',20,null,'{}',null,null,null);
  exception when raise_exception then
    if sqlerrm='Location required' then blocked:=true; else raise; end if;
  end;
  if not blocked then raise exception 'GPS rule not enforced'; end if;
  entry_id := public.create_daily_report(site,current_date,'Test',30,null,'{}',42.5,21.0,6);
  if not exists(select from public.report_locations where report_id=entry_id)
    or not exists(select from public.projects where id=site and progress=30) then raise exception 'Report not saved'; end if;

  perform set_config('request.jwt.claims',admin_claims,true);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  if not exists(select from public.get_organization_members(org,site) where user_id=worker_id and project_role='worker')
    or not exists(select from public.report_locations where report_id=entry_id)
    or not exists(select from public.project_contributors(site,array[worker_id]) where display_name='Test Worker')
    then raise exception 'Administrator view failed'; end if;
  perform public.assign_project_member(site,worker_id,'site_supervisor');

  perform set_config('request.jwt.claims',worker_claims,true);
  perform set_config('request.jwt.claim.sub',worker_id::text,true);
  expense := public.create_project_expense(site,current_date,12.50,'materials','Test','Test',true,null);
  if not exists(select from public.project_expenses where id=expense and status='submitted') then
    raise exception 'Supervisor expense failed';
  end if;

  perform set_config('request.jwt.claims',admin_claims,true);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.assign_project_member(site,worker_id,'finance');
  perform set_config('request.jwt.claims',worker_claims,true);
  perform set_config('request.jwt.claim.sub',worker_id::text,true);
  if exists(select id from public.daily_reports) or exists(select report_id from public.report_locations)
    then raise exception 'Finance report isolation failed'; end if;
  perform public.review_project_expense(expense,'approved',null);
  if not exists(select from public.get_project_financials(array[site]) where expenses=12.50) then
    raise exception 'Incorrect ledger'; end if;

  perform set_config('request.jwt.claims',admin_claims,true);
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform public.manage_company_member(org,worker_id,'remove',null);
  perform set_config('request.jwt.claims',worker_claims,true);
  perform set_config('request.jwt.claim.sub',worker_id::text,true);
  if exists(select id from public.projects) or exists(select from public.get_my_organizations())
    then raise exception 'Revocation failed'; end if;
end;
$test$;
rollback;
