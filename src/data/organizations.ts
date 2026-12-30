import { supabase, supabaseConfigError } from "@/lib/supabase";

export type OrganizationMembership = {
  organization_id: string;
  organization_name: string;
  organization_role: "owner_admin" | "member";
  is_default: boolean;
};

export type OrganizationMember = {
  user_id: string;
  display_name: string;
  email: string | null;
  organization_role: "owner_admin" | "member";
  project_role:
    "project_manager" | "site_supervisor" | "worker" | "finance" | null;
  project_member_active: boolean | null;
};

export type ProjectRole =
  "project_manager" | "site_supervisor" | "worker" | "finance";

function getSupabase() {
  if (!supabase) {
    console.error("[organizations] Supabase configuration is unavailable.", {
      configured: false,
      reason: supabaseConfigError
        ? "missing public environment setting"
        : "unknown",
    });
    throw new Error("Lidhja me shërbimin nuk është e disponueshme.");
  }
  return supabase;
}

export async function getMyOrganizations(): Promise<OrganizationMembership[]> {
  const { data, error } = await getSupabase().rpc("get_my_organizations");
  if (error) {
    console.error(
      "[organizations] Could not load the user's companies.",
      error,
    );
    throw new Error(
      error.code === "PGRST202"
        ? "Shërbimi i kompanive nuk është aktiv. Administratori i sistemit duhet të zbatojë migrimet në Supabase."
        : "Të dhënat e kompanisë nuk u ngarkuan. Provo përsëri.",
    );
  }
  return data;
}

export async function createOrganization(name: string): Promise<string> {
  const normalizedName = name.trim();
  if (normalizedName.length === 0) {
    throw new Error("Ju lutemi, shkruani emrin e kompanisë.");
  }
  if (normalizedName.length > 160) {
    throw new Error("Emri i kompanisë duhet të ketë maksimumi 160 karaktere.");
  }

  const client = getSupabase();
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) {
    console.error(
      "[organizations] Could not verify the current user.",
      authError,
    );
    throw new Error("Nuk u verifikua llogaria. Hyr përsëri dhe provo.");
  }
  if (!authData.user) {
    throw new Error("Për të krijuar kompani, identifikohu fillimisht.");
  }

  const { data, error } = await client.rpc("create_organization", {
    p_name: normalizedName,
  });
  if (error) {
    console.error("[organizations] create_organization RPC failed.", error);
    throw new Error("Kompania nuk u krijua. Provo përsëri.");
  }
  if (typeof data !== "string" || data.length === 0) {
    console.error("[organizations] create_organization returned no id.", {
      returnedData: data,
    });
    throw new Error("Kompania nuk u krijua. Provo përsëri.");
  }
  return data;
}

export async function setDefaultOrganization(
  organizationId: string,
): Promise<void> {
  const { error } = await getSupabase().rpc("set_default_organization", {
    p_organization_id: organizationId,
  });
  if (error) {
    console.error(
      "[organizations] Could not select the default company.",
      error,
    );
    throw new Error("Kompania nuk u zgjodh. Provo përsëri.");
  }
}

export async function acceptCompanyInvitation(code: string): Promise<string> {
  const { data, error } = await getSupabase().rpc("accept_company_invitation", {
    p_code: code.trim(),
  });
  if (error?.message === "Invitation attempt limit reached") {
    throw new Error(
      "Ke bërë 5 prova në 15 minuta. Prit pak dhe provo përsëri.",
    );
  }
  if (error || !data) {
    throw new Error(
      "Kodi është i pasaktë, ka skaduar, është përdorur ose i përket një llogarie tjetër.",
    );
  }
  return data;
}

export async function getOrganizationMembers(
  organizationId: string,
  projectId?: string,
): Promise<OrganizationMember[]> {
  const { data, error } = await getSupabase().rpc("get_organization_members", {
    p_organization_id: organizationId,
    p_project_id: projectId ?? null,
  });
  if (error) {
    console.error("[organizations] Could not load company members.", error);
    throw new Error("Anëtarët e kompanisë nuk u ngarkuan. Provo përsëri.");
  }
  return data;
}

export async function assignProjectMember(
  projectId: string,
  userId: string,
  role: ProjectRole,
): Promise<void> {
  const { error } = await getSupabase().rpc("assign_project_member", {
    p_project_id: projectId,
    p_user_id: userId,
    p_role: role,
  });
  if (error) {
    console.error("[organizations] Could not assign the project role.", error);
    throw new Error("Roli i projektit nuk u caktua. Provo përsëri.");
  }
}

export async function createCompanyInvitation(input: {
  organizationId: string;
  projectId: string | null;
  email: string | null;
  employeeName: string;
  projectRole: ProjectRole | null;
  invitationType: "email" | "code";
}): Promise<{ invitationCode: string } | { sent: true }> {
  if (input.invitationType === "code") {
    const { data, error } = await getSupabase().rpc("create_employee_code", {
      p_org: input.organizationId,
      p_project: input.projectId,
      p_name: input.employeeName,
      p_email: input.email,
      p_role: input.projectRole,
    });
    if (error || !data)
      throw new Error("Kodi nuk u krijua. Kontrollo rolin dhe kompaninë.");
    return { invitationCode: data };
  }
  const { data, error } = await getSupabase().functions.invoke<{
    invitationCode?: string;
    sent?: true;
    error?: string;
  }>("invite-member", {
    body: {
      organizationId: input.organizationId,
      projectId: input.projectId,
      email: input.email,
      employeeName: input.employeeName,
      projectRole: input.projectRole,
      invitationType: input.invitationType,
    },
  });

  if (error) {
    console.error("[organizations] Could not create/send invitation.", error);
    throw new Error(
      "Emaili nuk u dërgua. Për llogari ekzistuese ose pa shërbim emaili, zgjidh Kod dhe mbaje emailin e punonjësit.",
    );
  }
  if (data?.error) {
    console.error("[organizations] Invitation function returned an error.", {
      error: data.error,
    });
    throw new Error(
      "Emaili nuk u dërgua. Për llogari ekzistuese ose pa shërbim emaili, zgjidh Kod dhe mbaje emailin e punonjësit.",
    );
  }
  if (data?.invitationCode) {
    return { invitationCode: data.invitationCode };
  }
  if (data?.sent) {
    return { sent: true };
  }

  console.error(
    "[organizations] Invitation function returned an unexpected response.",
  );
  throw new Error("Ftesa nuk u dërgua. Provo përsëri.");
}
export async function getRoster(org: string, project?: string) {
  const [members, founder, pending] = await Promise.all([
    getOrganizationMembers(org, project),
    getSupabase().rpc("is_company_founder", { p_org: org }),
    getSupabase()
      .from("organization_invitations")
      .select(
        "id,email,employee_name,organization_role,project_id,project_role,expires_at",
      )
      .eq("organization_id", org)
      .is("accepted_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
  ]);
  if (founder.error || pending.error)
    throw new Error(
      "Lista e ftesave nuk u ngarkua. Kontrollo migrimet në Supabase.",
    );
  return { members, founder: founder.data, pending: pending.data };
}
export async function revokeInvitation(id: string) {
  const { error } = await getSupabase().rpc("revoke_invitation", { p_id: id });
  if (error) throw new Error("Ftesa nuk u anulua. Rifresko listën.");
}
export type MemberAction = "remove" | "unassign" | "owner_admin" | "member";
export async function manageMember(
  org: string,
  user: string,
  action: MemberAction,
  project: string,
) {
  const { error } = await getSupabase().rpc("manage_company_member", {
    p_org: org,
    p_user: user,
    p_action: action,
    p_project: project || null,
  });
  if (error)
    throw new Error(
      "Ndryshimi nuk u lejua. Kontrollo të drejtat dhe rifresko listën.",
    );
}

export async function transferFounder(org: string, user: string) {
  const { error } = await getSupabase().rpc("transfer_founder", {
    p_org: org,
    p_successor: user,
  });
  if (error)
    throw new Error(
      "Pronësia nuk u transferua. Kontrollo administratorin dhe migrimin e ri.",
    );
}

export async function renameCompany(org: string, name: string) {
  const { error } = await getSupabase().rpc("rename_company", {
    p_org: org,
    p_name: name,
  });
  if (error) throw new Error("Emri i kompanisë nuk u ndryshua.");
}
