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

export async function getProjects(
  organizationId?: string,
): Promise<SupabaseProject[]> {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? "Supabase is not configured.");
  }

  const projectQuery = supabase
    .from("projects")
    .select(projectFields)
    .order("created_at", { ascending: false });
  const { data, error } = organizationId
    ? await projectQuery.eq("organization_id", organizationId)
    : await projectQuery;

  if (error) {
    throw new Error(`Nuk u morën projektet nga Supabase: ${error.message}`);
  }

  return attachProjectFinances(data);
}

export async function getProjectById(
  id: string,
): Promise<SupabaseProject | null> {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? "Supabase is not configured.");
  }

  const { data, error } = await supabase
    .from("projects")
    .select(projectFields)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error(`Nuk u mor projekti nga Supabase: ${error.message}`);
  }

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
