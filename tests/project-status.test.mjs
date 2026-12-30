import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calculateRemainingBudget,
  countProjectsByStatus,
  expenseTotals,
  mergeHistory,
  projectStatuses,
  statusLabels,
} from "../src/utils/construction-project.ts";

test("budget and loaded expense totals use cents and exclude rejected rows", () => {
  assert.equal(calculateRemainingBudget(0.3, 0.1), 0.2);
  assert.equal(calculateRemainingBudget(0, 5.05), -5.05);
  assert.deepEqual(
    expenseTotals([
      { amount: 0.1, status: "submitted", is_unplanned: true },
      { amount: 0.2, status: "submitted", is_unplanned: false },
      { amount: 0.2, status: "approved", is_unplanned: true },
      { amount: 300, status: "rejected", is_unplanned: true },
    ]),
    { pending: 0.3, approved: 0.2, unplanned: 0.3 },
  );
});

test("overlapping pages update a reviewed expense without double counting it", () => {
  const first = [{ id: "a" }, { id: "b", status: "submitted" }];
  const next = [{ id: "b", status: "approved" }, { id: "c" }];
  assert.deepEqual(mergeHistory(first, next), [first[0], ...next]);
  assert.equal(first[1].status, "submitted");
});

test("the overview includes projects with the default status", () => {
  const counts = countProjectsByStatus([
    { status: "Planned", progress: 0 },
    { status: "Planned", progress: 35 },
  ]);
  assert.ok(projectStatuses.includes("Planned"));
  assert.equal(statusLabels.Planned, "Planifikuar");
  assert.deepEqual(counts, {
    Planned: 2,
    "In Progress": 0,
    Delayed: 0,
    Completed: 0,
  });
});

test("the displayed counts cover each project once and reset after a refresh", () => {
  const projects = [
    "In Progress",
    "Delayed",
    "Completed",
    "Planned",
    "In Progress",
  ].map((status) => ({ status }));
  const counts = countProjectsByStatus(projects);
  assert.equal(counts["In Progress"], 2);
  assert.equal(counts.Delayed, 1);
  assert.equal(counts.Completed, 1);
  assert.equal(
    projectStatuses.reduce((sum, key) => sum + counts[key], 0),
    projects.length,
  );
  assert.ok(
    Object.values(countProjectsByStatus([])).every((count) => count === 0),
  );
});
