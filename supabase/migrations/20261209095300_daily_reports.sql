create table if not exists public.daily_reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  author_id uuid not null references auth.users(id) default auth.uid(),
  report_date date not null default current_date,
  work_description text not null
    check (char_length(btrim(work_description)) between 1 and 5000),
  progress_percent integer
    check (progress_percent is null or progress_percent between 0 and 100),
  expenses numeric(12, 2) not null default 0
    check (expenses >= 0 and expenses < 10000000000),
  issues text check (issues is null or char_length(issues) <= 5000),
  photo_paths text[] not null default '{}'
    check (
      cardinality(photo_paths) <= 5
      and array_position(photo_paths, null) is null
    ),
  created_at timestamptz not null default now()
);

create index if not exists daily_reports_project_date_idx
  on public.daily_reports (project_id, report_date desc, created_at desc);

alter table public.daily_reports enable row level security;

revoke all privileges on table public.daily_reports from anon, public;
grant select on table public.daily_reports to authenticated;

drop policy if exists daily_reports_select_owned_projects
  on public.daily_reports;
create policy daily_reports_select_owned_projects
  on public.daily_reports
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.projects
      where projects.id = daily_reports.project_id
        and projects.pronari_id = auth.uid()
    )
  );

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
  v_project_owner uuid;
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

  select projects.pronari_id
    into v_project_owner
    from public.projects
    where projects.id = p_project_id
    for update;

  if not found or v_project_owner is distinct from auth.uid() then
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
      and projects.pronari_id = auth.uid();

  return v_report_id;
end;
$$;

revoke all privileges on function public.create_daily_report(
  uuid, date, text, integer, numeric, text, text[]
) from public, anon;
grant execute on function public.create_daily_report(
  uuid, date, text, integer, numeric, text, text[]
) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'daily-report-photos',
  'daily-report-photos',
  false,
  8388608,
  array['image/jpeg']::text[]
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1
    from storage.buckets
    where id = 'daily-report-photos'
      and public = false
      and file_size_limit = 8388608
      and allowed_mime_types = array['image/jpeg']::text[]
  ) then
    raise exception
      'The daily-report-photos bucket already exists with unexpected settings. Review it before applying this migration.';
  end if;
end;
$$;

drop policy if exists daily_report_photos_select_owned_projects
  on storage.objects;
create policy daily_report_photos_select_owned_projects
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'daily-report-photos'
    and (storage.foldername(objects.name))[1] = auth.uid()::text
    and exists (
      select 1
      from public.projects
      where projects.id::text = (storage.foldername(objects.name))[2]
        and projects.pronari_id = auth.uid()
    )
  );

drop policy if exists daily_report_photos_insert_owned_projects
  on storage.objects;
create policy daily_report_photos_insert_owned_projects
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'daily-report-photos'
    and (storage.foldername(objects.name))[1] = auth.uid()::text
    and exists (
      select 1
      from public.projects
      where projects.id::text = (storage.foldername(objects.name))[2]
        and projects.pronari_id = auth.uid()
    )
  );

drop policy if exists daily_report_photos_delete_owned_projects
  on storage.objects;
create policy daily_report_photos_delete_owned_projects
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'daily-report-photos'
    and (storage.foldername(objects.name))[1] = auth.uid()::text
    and exists (
      select 1
      from public.projects
      where projects.id::text = (storage.foldername(objects.name))[2]
        and projects.pronari_id = auth.uid()
    )
  );
