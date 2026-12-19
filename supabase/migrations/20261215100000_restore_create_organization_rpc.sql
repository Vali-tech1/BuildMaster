create or replace function public.create_organization(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_organization_id uuid;
  v_name text := pg_catalog.btrim(p_name);
begin
  if v_user_id is null then
    raise exception 'Authentication is required.'
      using errcode = '42501';
  end if;

  if v_name is null or pg_catalog.char_length(v_name) not between 1 and 160 then
    raise exception 'Company name must contain between 1 and 160 characters.'
      using errcode = '22023';
  end if;

  -- Serialize company creation for this user so simultaneous requests cannot
  -- both claim the single default-membership slot.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

  insert into public.organizations (name, created_by)
  values (v_name, v_user_id)
  returning id into v_organization_id;

  insert into public.organization_memberships (
    organization_id,
    user_id,
    role,
    is_active,
    is_default
  )
  values (
    v_organization_id,
    v_user_id,
    'owner_admin',
    true,
    not exists (
      select 1
      from public.organization_memberships
      where user_id = v_user_id
        and is_default
    )
  );

  return v_organization_id;
end;
$$;

revoke all privileges on function public.create_organization(text)
  from public, anon;
grant execute on function public.create_organization(text)
  to authenticated;

notify pgrst, 'reload schema';
