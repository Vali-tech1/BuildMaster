import { supabase, supabaseConfigError } from "@/lib/supabase";
import type {
  ProjectRow,
  ProjectStatus,
  SupabaseProject,
} from "@/data/supabaseProject.types";

export type NewProject = {
  organizationId: string;
  requireLocation: boolean;
  name: string;
  location: string | null;
  description: string | null;
  status: ProjectStatus;
  progress: number;
  budget: number;
};

type ProjectWithoutFinances = Omit<ProjectRow, "budget" | "expenses">;

const projectFields =
  "id,name,location,description,status,progress,created_at,pronari_id,organization_id,is_demo,require_report_location";

async function attachProjectFinances(
  projects: ProjectWithoutFinances[],
): Promise<SupabaseProject[]> {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? "Supabase is not configured.");
  }

  if (projects.length === 0) {
    return [];
  }

  const ids = projects.map((p) => p.id);
  const [{ data: finances, error }, summary] = await Promise.all([
    supabase.rpc("get_project_financials", { p_project_ids: ids }),
    supabase.rpc("project_summary", { p_ids: ids }),
  ]);
  if (error || summary.error)
    throw new Error(
      "Përmbledhja e projekteve nuk u ngarkua. Kontrollo migrimet në Supabase.",
    );
  const roles = new Map(summary.data.map((r) => [r.project_id, r]));
  const financeByProjectId = new Map(
    finances.map((finance) => [finance.project_id, finance]),
  );

  return projects.map((project) => {
    const finance = financeByProjectId.get(project.id);
    const access = roles.get(project.id);
    if (!access)
      throw new Error("Qasja në projekt ndryshoi. Rifresko projektet.");
    return {
      ...project,
      ...access,
      budget: finance?.budget ?? null,
      expenses: finance?.expenses ?? null,
    };
  });
}

export type TeamProject = Pick<SupabaseProject, "id" | "name" | "my_role">;

export async function getTeamProjects(
  organizationId: string,
  isAdmin: boolean,
): Promise<TeamProject[]> {
  if (!supabase) throw new Error(supabaseConfigError ?? "Lidhja mungon.");
  const { data, error } = await supabase
    .from("projects")
    .select("id,name")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Projektet e ekipit nuk u ngarkuan.");
  if (!data.length) return [];
  if (isAdmin) return data.map((p) => ({ ...p, my_role: "owner_admin" }));

  const summary = await supabase.rpc("project_summary", {
    p_ids: data.map((p) => p.id),
  });
  if (summary.error) throw new Error("Rolet e projekteve nuk u ngarkuan.");
  const roles = new Map(summary.data.map((p) => [p.project_id, p.my_role]));
  return data.flatMap((project) => {
    const role = roles.get(project.id);
    return role ? [{ ...project, my_role: role }] : [];
  });
}

export async function setArchived(projectId: string, archived: boolean) {
  if (!supabase) throw new Error("Lidhja mungon.");
  const { error } = await supabase.rpc("archive_project", {
    p_project: projectId,
    p_archive: archived,
  });
  if (error)
    throw new Error(
      "Arkivi nuk u ndryshua. Verifiko rolin, statusin dhe migrimin e ri.",
    );
}

async function loadSites(
  filter: { org?: string; id?: string },
  legacy = false,
): Promise<ProjectWithoutFinances[]> {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? "Supabase is not configured.");
  }

  const table = supabase.from("projects");
  const query = legacy
    ? table.select(projectFields)
    : table.select(`${projectFields},archived_at` as const);
  query.order("created_at", { ascending: false });
  if (filter.org) query.eq("organization_id", filter.org);
  if (filter.id) query.eq("id", filter.id);
  const { data, error } = await query;
  if (!legacy && error?.code === "42703") return loadSites(filter, true);
  if (error) {
    throw new Error(`Nuk u morën projektet nga Supabase: ${error.message}`);
  }

  return data;
}

export async function getProjects(organizationId?: string) {
  return attachProjectFinances(await loadSites({ org: organizationId }));
}

export async function getProjectById(
  id: string,
): Promise<SupabaseProject | null> {
  if (!id) return null;
  const [data] = await loadSites({ id });
  if (!data) {
    return null;
  }

  const [project] = await attachProjectFinances([data]);
  return project;
}

export async function updateProjectDetails(input: {
  id: string;
  name: string;
  location: string | null;
  description: string | null;
  status: ProjectStatus;
}): Promise<SupabaseProject> {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? "Supabase is not configured.");
  }
  const { data, error } = await supabase
    .from("projects")
    .update({
      name: input.name,
      location: input.location,
      description: input.description,
      status: input.status,
    })
    .eq("id", input.id)
    .select(projectFields)
    .single();
  if (error) throw new Error(`Projekti nuk u përditësua: ${error.message}`);
  const [updatedProject] = await attachProjectFinances([data]);
  return updatedProject;
}

export async function createProject(project: NewProject): Promise<string> {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? "Supabase is not configured.");
  }

  const { data, error } = await supabase.rpc("add_project", {
    p_org: project.organizationId,
    p_name: project.name,
    p_location: project.location,
    p_description: project.description,
    p_status: project.status,
    p_progress: project.progress,
    p_budget: project.budget,
    p_require_location: project.requireLocation,
  });
  if (error)
    throw new Error(
      "Projekti nuk u ruajt. Kontrollo të dhënat dhe rolin në kompani.",
    );
  return data;
}
export async function setLocationRule(id: string, required: boolean) {
  if (!supabase) throw new Error("Lidhja mungon.");
  const { error } = await supabase.rpc("set_report_location_required", {
    p_project: id,
    p_required: required,
  });
  if (error) throw new Error("Rregulli i vendndodhjes nuk u ruajt.");
}
