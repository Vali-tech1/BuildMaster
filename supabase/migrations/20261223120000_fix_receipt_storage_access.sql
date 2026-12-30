-- In the subquery an unqualified "name" resolves to projects.name.
-- Match the project ID in the private object's path instead.
alter policy active_receipt_access on storage.objects
  using (
    objects.bucket_id <> 'daily-report-photos'
    or split_part(objects.name, '/', 3) <> 'expenses'
    or exists (
      select 1
      from public.projects as p
      where p.id::text = split_part(objects.name, '/', 2)
        and public.has_project_role(
          p.id, array['site_supervisor', 'project_manager', 'finance']::text[]
        )
    )
  );
