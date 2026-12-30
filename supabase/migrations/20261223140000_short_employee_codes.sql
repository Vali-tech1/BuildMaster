-- Only manually shared invitations use short codes. Keep email links unchanged.
create schema buildmaster_invite;
revoke all on schema buildmaster_invite from public, anon, authenticated;

create table buildmaster_invite.attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  times timestamptz[] not null default '{}'
);
revoke all on buildmaster_invite.attempts from public, anon, authenticated;
alter table buildmaster_invite.attempts enable row level security;

create function public.create_employee_code(
  p_org uuid, p_project uuid, p_name text, p_email text, p_role text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  original text;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea;
  candidate text;
begin
  -- Reuse all membership, scope, role and email checks. The provisional token
  -- never leaves this transaction. Only the final code's digest is persisted.
  original := public.register_employee(p_org, p_project, p_name, p_email, p_role);
  for attempt in 1..32 loop
    bytes := extensions.gen_random_bytes(5);
    candidate := '';
    for i in 0..4 loop
      candidate := candidate || substr(alphabet, 1 + (get_byte(bytes, i) % 32), 1);
    end loop;
    continue when candidate !~ '[A-Z]' or candidate !~ '[2-9]';
    begin
      update public.organization_invitations
      set code_hash = extensions.digest(convert_to(candidate, 'UTF8'), 'sha256'),
          expires_at = case when email is null then now() + interval '15 minutes'
                            else expires_at end
      where code_hash = extensions.digest(convert_to(original, 'UTF8'), 'sha256')
        and organization_id = p_org and created_by = auth.uid();
      if not found then raise exception 'Invitation unavailable'; end if;
      return candidate;
    exception when unique_violation then
      -- Used and expired codes also remain reserved.
      continue;
    end;
  end loop;
  raise exception 'Please retry generating the invitation';
end;
$$;
revoke all on function public.create_employee_code(uuid,uuid,text,text,text) from public, anon;
grant execute on function public.create_employee_code(uuid,uuid,text,text,text) to authenticated;

-- Keep one implementation of role assignment, email matching and single use.
alter function public.accept_company_invitation(text) set schema buildmaster_invite;
revoke all on function buildmaster_invite.accept_company_invitation(text)
  from public, anon, authenticated;

create function public.accept_company_invitation(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  code text := btrim(p_code);
  recent timestamptz[];
  checked_at timestamptz;
begin
  if actor is null then raise exception 'Sign in before accepting an invitation'; end if;
  if code ~ '^[0-9a-f]{64}$' then
    return buildmaster_invite.accept_company_invitation(code);
  end if;
  if code is null or code !~ '^[a-zA-Z0-9]{5}$' then
    raise exception 'Invalid invitation format';
  end if;

  -- Serialize concurrent submissions from this account. Store only the last
  -- five timestamps, never the entered code or the user's email.
  insert into buildmaster_invite.attempts(user_id) values (actor)
    on conflict (user_id) do nothing;
  select times into recent from buildmaster_invite.attempts
    where user_id = actor for update;
  checked_at := clock_timestamp();
  recent := array(select t from unnest(recent) t where t > checked_at - interval '15 minutes');
  if cardinality(recent) >= 5 then
    raise exception 'Invitation attempt limit reached';
  end if;
  update buildmaster_invite.attempts set times = array_append(recent, checked_at)
    where user_id = actor;
  begin
    return buildmaster_invite.accept_company_invitation(upper(code));
  exception when raise_exception then
    -- Returning null for a bad code commits the attempt counter. Raising an
    -- exception here would undo the counter along with the failed operation.
    if sqlerrm in ('The invitation is invalid, expired, or already used.',
                   'This invitation belongs to a different email address.') then
      return null;
    end if;
    raise;
  end;
end;
$$;
revoke all on function public.accept_company_invitation(text) from public, anon;
grant execute on function public.accept_company_invitation(text) to authenticated;
notify pgrst, 'reload schema';
