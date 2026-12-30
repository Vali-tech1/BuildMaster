import type { SupabaseProject } from "@/data/supabaseProject.types";

export function portfolio(projects: readonly SupabaseProject[]) {
  let budget = 0,
    spent = 0,
    over = 0,
    count = 0;
  for (const project of projects) {
    if (project.is_demo || project.budget === null || project.expenses === null)
      continue;
    count++;
    budget += Math.round(project.budget * 100);
    spent += Math.round(project.expenses * 100);
    if (project.expenses > project.budget) over++;
  }
  return {
    count,
    budget: budget / 100,
    spent: spent / 100,
    balance: (budget - spent) / 100,
    over,
    percent: budget ? Math.round((spent * 100) / budget) : null,
  };
}
