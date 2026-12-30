import type { ConstructionProject } from "@/data/constructionProject.types";

export const constructionProjectDemo: ConstructionProject = {
  id: "buildmaster-tower",
  name: "Residential Complex – BuildMaster Tower",
  location: "Mitrovica, Kosovo",
  status: "In Progress",
  manager: "Project Manager",
  startDate: "2026-03-01",
  expectedCompletionDate: "2027-03-01",
  totalBudget: 250_000,
  actualExpenses: 142_500,
  progressPercent: 64,
  workers: 18,
  activeTasks: 12,
  completedTasks: 24,
  delayedTasks: 2,
};
