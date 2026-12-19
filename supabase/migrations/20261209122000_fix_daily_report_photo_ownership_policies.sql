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
