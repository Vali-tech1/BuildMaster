import type {
  SiteRole,
  ProjectStatus,
  ProjectExpense,
} from "@/data/supabaseProject.types";
export const roleLabels: Record<SiteRole, string> = {
  owner_admin: "Administrator",
  project_manager: "Menaxher projekti",
  site_supervisor: "Kryepunëtor",
  worker: "Punëtor",
  finance: "Financë",
};
export const statusLabels: Record<ProjectStatus, string> = {
  Planned: "Planifikuar",
  "In Progress": "Në zhvillim",
  Delayed: "Me vonesë",
  Completed: "Përfunduar",
};
export const projectStatuses = Object.keys(statusLabels) as ProjectStatus[];

export function countProjectsByStatus(
  projects: readonly { status: ProjectStatus }[],
) {
  const counts: Record<ProjectStatus, number> = {
    Planned: 0,
    "In Progress": 0,
    Delayed: 0,
    Completed: 0,
  };
  for (const project of projects) counts[project.status]++;
  return counts;
}

const currencyFormatter = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 2,
});

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

export function formatProjectCurrency(amount: number) {
  return currencyFormatter.format(amount);
}

export function formatProjectDate(date: string) {
  return dateFormatter.format(new Date(`${date}T00:00:00Z`));
}

export function calculateProjectProgress(progressPercent: number) {
  if (!Number.isFinite(progressPercent)) {
    return 0;
  }

  return Math.round(Math.min(100, Math.max(0, progressPercent)));
}

export function calculateRemainingBudget(
  totalBudget: number,
  expenses: number,
) {
  return (Math.round(totalBudget * 100) - Math.round(expenses * 100)) / 100;
}

export function expenseTotals(
  expenses: readonly Pick<
    ProjectExpense,
    "status" | "amount" | "is_unplanned"
  >[],
) {
  let pending = 0;
  let approved = 0;
  let unplanned = 0;
  for (const expense of expenses) {
    if (expense.status === "rejected") continue;
    const cents = Math.round(expense.amount * 100);
    if (expense.status === "submitted") pending += cents;
    if (expense.status === "approved") approved += cents;
    if (expense.is_unplanned) unplanned += cents;
  }
  return {
    pending: pending / 100,
    approved: approved / 100,
    unplanned: unplanned / 100,
  };
}

// A new entry from another device can push a row onto the next page.
export function mergeHistory<T extends { id: string }>(
  current: T[],
  page: T[],
) {
  const byId = new Map(current.map((row) => [row.id, row]));
  for (const row of page) byId.set(row.id, row);
  return [...byId.values()];
}
