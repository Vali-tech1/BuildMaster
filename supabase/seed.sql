do $$
declare
  auth_user_count integer;
  first_user_id uuid;
  demo_org uuid;
begin
  select count(*) into auth_user_count from auth.users;
  if auth_user_count = 0 then return; end if;
  if auth_user_count <> 1 then
    raise exception
      'Seed data requires exactly one Auth user so ownership is unambiguous.';
  end if;

  select id into first_user_id
  from auth.users
  order by created_at
  limit 1;

  -- Never mix sample rows into the active production company.
  demo_org := '88888888-8888-4888-8888-888888888888';
  insert into public.organizations(id,name,created_by)
    values(demo_org,'BuildMaster · DEMO',first_user_id) on conflict(id) do nothing;
  if not exists(select from public.organizations where id=demo_org and created_by=first_user_id and name='BuildMaster · DEMO')
    then raise exception 'Unexpected demo organization'; end if;
  insert into public.organization_memberships(organization_id,user_id,role)
    values(demo_org,first_user_id,'owner_admin') on conflict do nothing;

  insert into public.projects
    (id, name, location, description, status, progress, budget, expenses, is_demo, pronari_id, organization_id)
  values
    ('11111111-1111-4111-8111-111111111111', 'Residential Complex - BuildMaster Tower', 'Mitrovica, Kosovo', 'Fictional demo construction project.', 'In Progress', 64, 250000, 142500, true, first_user_id, demo_org),
    ('22222222-2222-4222-8222-222222222222', 'Commercial Building', 'Pristina, Kosovo', 'Fictional demo construction project.', 'In Progress', 35, 180000, 65000, true, first_user_id, demo_org),
    ('33333333-3333-4333-8333-333333333333', 'Road Construction Project', 'Vushtrri, Kosovo', 'Fictional demo construction project.', 'Completed', 100, 95000, 91000, true, first_user_id, demo_org),
    ('44444444-4444-4444-8444-444444444444', 'Residential Building', 'Peja, Kosovo', 'Fictional demo construction project.', 'Planned', 0, 320000, 0, true, first_user_id, demo_org),
    ('55555555-5555-4555-8555-555555555555', 'Office Renovation', 'Mitrovica, Kosovo', 'Fictional demo construction project.', 'In Progress', 72, 45000, 31000, true, first_user_id, demo_org)
  on conflict (id) do nothing;
end
$$;
