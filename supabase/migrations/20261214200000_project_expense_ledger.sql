create table if not exists public.project_expenses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  expense_date date not null default current_date,
  amount numeric(12, 2) not null check (amount > 0 and amount < 10000000000),
  category text not null check (category in ('materials', 'labor', 'transport', 'equipment', 'other')),
  payee text not null check (char_length(btrim(payee)) between 1 and 200),
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  receipt_path text,
  is_unplanned boolean not null default false,
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected')),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  check (
    (status = 'submitted' and reviewed_by is null and reviewed_at is null)
    or (status <> 'submitted' and reviewed_by is not null and reviewed_at is not null)
  )
);

create index if not exists project_expenses_project_date_idx
  on public.project_expenses (project_id, expense_date desc, created_at desc);

create table if not exists public.project_expense_events (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.project_expenses(id) on delete cascade,
  actor_id uuid not null references auth.users(id),
  action text not null check (action in ('created', 'approved', 'rejected')),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists project_expense_events_expense_idx
  on public.project_expense_events (expense_id, created_at);

alter table public.project_expenses enable row level security;
alter table public.project_expense_events enable row level security;

revoke all privileges on table public.project_expenses from anon, public;
revoke all privileges on table public.project_expense_events from anon, public;
grant select on table public.project_expenses to authenticated;
grant select on table public.project_expense_events to authenticated;

drop policy if exists project_expenses_finance_read on public.project_expenses;
create policy project_expenses_finance_read
  on public.project_expenses
  for select to authenticated
  using (
    public.is_organization_admin(
      (select projects.organization_id from public.projects where projects.id = project_expenses.project_id)
    )
    or public.has_project_role(project_id, array['project_manager', 'finance']::text[])
    or (
      created_by = auth.uid()
      and public.has_project_role(project_id, array['site_supervisor']::text[])
    )
  );

drop policy if exists project_expense_events_finance_read on public.project_expense_events;
create policy project_expense_events_finance_read
  on public.project_expense_events
  for select to authenticated
  using (
    exists (
      select 1
      from public.project_expenses
      where project_expenses.id = project_expense_events.expense_id
        and (
          public.is_organization_admin(
            (select projects.organization_id from public.projects where projects.id = project_expenses.project_id)
          )
          or public.has_project_role(project_expenses.project_id, array['project_manager', 'finance']::text[])
        )
    )
  );

drop policy if exists daily_report_photos_select_assigned_projects on storage.objects;
create policy daily_report_photos_select_assigned_projects
  on storage.objects for select to authenticated
  using (
    bucket_id = 'daily-report-photos'
    and (
      (
        (storage.foldername(objects.name))[3] = 'expenses'
        and (
          (storage.foldername(objects.name))[1] = auth.uid()::text
          or public.has_project_role(
            ((storage.foldername(objects.name))[2])::uuid,
            array['project_manager', 'finance']::text[]
          )
        )
      )
      or (
        coalesce((storage.foldername(objects.name))[3], '') <> 'expenses'
        and public.has_project_role(
          ((storage.foldername(objects.name))[2])::uuid,
          array['project_manager', 'site_supervisor', 'worker']::text[]
        )
      )
    )
  );

drop policy if exists daily_report_photos_insert_assigned_projects on storage.objects;
create policy daily_report_photos_insert_assigned_projects
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'daily-report-photos'
    and (storage.foldername(objects.name))[1] = auth.uid()::text
    and (
      (
        (storage.foldername(objects.name))[3] = 'expenses'
        and public.has_project_role(
          ((storage.foldername(objects.name))[2])::uuid,
          array['project_manager', 'finance', 'site_supervisor']::text[]
        )
      )
      or (
        coalesce((storage.foldername(objects.name))[3], '') <> 'expenses'
        and public.has_project_role(
          ((storage.foldername(objects.name))[2])::uuid,
          array['project_manager', 'site_supervisor', 'worker']::text[]
        )
      )
    )
  );

drop policy if exists daily_report_photos_delete_assigned_projects on storage.objects;
create policy daily_report_photos_delete_assigned_projects
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'daily-report-photos'
    and (storage.foldername(objects.name))[1] = auth.uid()::text
    and (
      (
        (storage.foldername(objects.name))[3] = 'expenses'
        and public.has_project_role(
          ((storage.foldername(objects.name))[2])::uuid,
          array['project_manager', 'finance', 'site_supervisor']::text[]
        )
      )
      or (
        coalesce((storage.foldername(objects.name))[3], '') <> 'expenses'
        and public.has_project_role(
          ((storage.foldername(objects.name))[2])::uuid,
          array['project_manager', 'site_supervisor', 'worker']::text[]
        )
      )
    )
  );

drop function if exists public.create_project_expense(uuid, date, numeric, text, text, text, boolean);
create or replace function public.create_project_expense(
  p_project_id uuid,
  p_expense_date date,
  p_amount numeric,
  p_category text,
  p_payee text,
  p_description text,
  p_is_unplanned boolean,
  p_receipt_path text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expense_id uuid;
  v_organization_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;
  if p_expense_date is null
    or p_amount is null or p_amount <= 0 or p_amount >= 10000000000
    or p_category is null
    or p_category not in ('materials', 'labor', 'transport', 'equipment', 'other')
    or p_payee is null or char_length(btrim(p_payee)) not between 1 and 200
    or p_description is null or char_length(btrim(p_description)) not between 1 and 2000
    or (p_receipt_path is not null and (
      char_length(p_receipt_path) > 512
      or
      left(p_receipt_path, char_length(auth.uid()::text || '/' || p_project_id::text || '/expenses/'))
        <> (auth.uid()::text || '/' || p_project_id::text || '/expenses/')
      or char_length(p_receipt_path) <= char_length(auth.uid()::text || '/' || p_project_id::text || '/expenses/')
    )) then
    raise exception 'Expense details are invalid.';
  end if;

  select organization_id into v_organization_id
  from public.projects where id = p_project_id;

  if not found or (
    not public.is_organization_admin(v_organization_id)
    and not public.has_project_role(p_project_id, array['project_manager', 'finance', 'site_supervisor']::text[])
  ) then
    raise exception 'The project was not found or you cannot record its expenses.';
  end if;

  insert into public.project_expenses (
    project_id, expense_date, amount, category, payee, description, is_unplanned, receipt_path
  ) values (
    p_project_id, p_expense_date, p_amount, p_category, btrim(p_payee), btrim(p_description), coalesce(p_is_unplanned, false), p_receipt_path
  ) returning id into v_expense_id;

  insert into public.project_expense_events (expense_id, actor_id, action)
  values (v_expense_id, auth.uid(), 'created');

  return v_expense_id;
end;
$$;

create or replace function public.review_project_expense(
  p_expense_id uuid,
  p_status text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project_id uuid;
  v_organization_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  if p_status is null or p_status not in ('approved', 'rejected') then raise exception 'Review status is invalid.'; end if;
  if p_note is not null and char_length(p_note) > 1000 then raise exception 'Review note is too long.'; end if;
  if p_status = 'rejected' and nullif(btrim(p_note), '') is null then
    raise exception 'A note is required when rejecting an expense.';
  end if;

  select project_id into v_project_id
  from public.project_expenses
  where id = p_expense_id and status = 'submitted'
  for update;
  if not found then raise exception 'Expense was not found.'; end if;

  select organization_id into v_organization_id
  from public.projects where id = v_project_id;
  if not public.is_organization_admin(v_organization_id)
    and not public.has_project_role(v_project_id, array['project_manager', 'finance']::text[]) then
    raise exception 'You cannot review expenses for this project.';
  end if;

  update public.project_expenses
  set status = p_status,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_note = nullif(btrim(p_note), '')
  where id = p_expense_id;

  insert into public.project_expense_events (expense_id, actor_id, action, note)
  values (p_expense_id, auth.uid(), p_status, nullif(btrim(p_note), ''));
end;
$$;

create or replace function public.get_project_financials(p_project_ids uuid[])
returns table (project_id uuid, budget numeric, expenses numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select projects.id,
         projects.budget,
         projects.expenses + coalesce(ledger.total, 0)
  from public.projects
  left join (
    select project_expenses.project_id, sum(project_expenses.amount) as total
    from public.project_expenses
    where project_expenses.status <> 'rejected'
    group by project_expenses.project_id
  ) ledger on ledger.project_id = projects.id
  where projects.id = any(coalesce(p_project_ids, '{}'::uuid[]))
    and public.can_access_project(projects.id)
    and public.has_project_role(projects.id, array['project_manager', 'finance']::text[]);
$$;

create or replace function public.get_project_expense_permissions(p_project_id uuid)
returns table (can_create boolean, can_review boolean, can_view_all boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.is_organization_admin(projects.organization_id)
      or public.has_project_role(projects.id, array['project_manager', 'finance', 'site_supervisor']::text[]),
    public.is_organization_admin(projects.organization_id)
      or public.has_project_role(projects.id, array['project_manager', 'finance']::text[]),
    public.is_organization_admin(projects.organization_id)
      or public.has_project_role(projects.id, array['project_manager', 'finance']::text[])
  from public.projects
  where projects.id = p_project_id
    and public.can_access_project(projects.id);
$$;

create or replace function public.get_project_management_permission(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects
    where projects.id = p_project_id
      and public.can_access_project(projects.id)
      and (
        public.is_organization_admin(projects.organization_id)
        or public.has_project_role(projects.id, array['project_manager']::text[])
      )
  );
$$;

revoke all privileges on function public.create_project_expense(uuid, date, numeric, text, text, text, boolean, text) from public, anon;
revoke all privileges on function public.review_project_expense(uuid, text, text) from public, anon;
revoke all privileges on function public.get_project_expense_permissions(uuid) from public, anon;
revoke all privileges on function public.get_project_management_permission(uuid) from public, anon;
grant execute on function public.create_project_expense(uuid, date, numeric, text, text, text, boolean, text) to authenticated;
grant execute on function public.review_project_expense(uuid, text, text) to authenticated;
grant execute on function public.get_project_expense_permissions(uuid) to authenticated;
grant execute on function public.get_project_management_permission(uuid) to authenticated;
