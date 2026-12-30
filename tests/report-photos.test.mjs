import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { before, test } from "node:test";
import { createClient } from "@supabase/supabase-js";

const first = "author/site/first.jpg";
const second = "author/site/second.jpg";
const receipt = "supervisor/site/expenses/receipt.jpg";
const missingLink = "supervisor/site/expenses/second.jpg";
const bucket = "/storage/v1/object/daily-report-photos/";
const jpeg = Uint8Array.of(255, 216, 255, 224, 255, 217);

// Run the actual Supabase client against local responses only.
export const supabaseConfigError = null;
export const supabase = createClient("https://example.invalid", "test", {
  accessToken: async () => "test-session",
  global: {
    fetch: async (url, init) => {
      const path = new URL(url).pathname;
      const params = new URL(url).searchParams;
      if (path === "/rest/v1/projects") {
        assert.equal(params.get("select"), "id,name");
        assert.equal(params.get("organization_id"), "eq.team");
        return Response.json([{ id: "site", name: "Test" }]);
      }
      if (path === "/rest/v1/rpc/project_summary")
        return Response.json([{ project_id: "site", my_role: "worker" }]);
      if (path === "/rest/v1/project_expenses") {
        if (params.get("project_id") === "eq.large") {
          assert.equal(
            params.get("order"),
            "expense_date.desc,created_at.desc,id.desc",
          );
          assert.equal(params.get("limit"), "21");
          const offset = Number(params.get("offset"));
          return Response.json(
            Array.from({ length: 21 - offset }, (_, i) => ({
              id: String(offset + i),
              created_by: "supervisor",
              reviewed_by: null,
              receipt_path: offset + i === 20 ? "next-page.jpg" : null,
            })),
          );
        }
        const pending = {
          created_by: "supervisor",
          reviewed_by: null,
          status: "submitted",
        };
        return Response.json(
          [receipt, missingLink, null].map((receipt_path) => ({
            ...pending,
            receipt_path,
          })),
        );
      }
      if (
        path === "/rest/v1/daily_reports" &&
        params.get("project_id") === "eq.export"
      ) {
        assert.deepEqual(params.getAll("report_date"), [
          "gte.2026-12-01",
          "lte.2026-12-31",
        ]);
        const offset = Number(params.get("offset"));
        return Response.json(
          Array.from({ length: offset === 0 ? 100 : 1 }, (_, i) => ({
            author_id: "a",
            report_date: "2026-12-01",
            work_description: "Puna " + (offset + i),
            progress_percent: 10,
            issues: null,
            photo_paths: [first],
          })),
        );
      }
      if (path === "/rest/v1/daily_reports")
        return Response.json([
          { id: "report", author_id: "author", photo_paths: [first, second] },
          { id: "empty", author_id: "author", photo_paths: [] },
        ]);
      if (
        path === "/rest/v1/report_locations" ||
        path === "/rest/v1/rpc/project_contributors"
      )
        return Response.json([]);
      if (path === "/storage/v1/object/sign/daily-report-photos") {
        const { paths } = JSON.parse(init.body);
        if (paths.includes("next-page.jpg")) {
          signedPages.push(paths);
          return Response.json([]);
        }
        if (paths.includes(receipt)) {
          assert.deepEqual(paths, [receipt, missingLink]);
          return Response.json([
            { path: missingLink, signedURL: null, error: "missing" },
            { path: receipt, signedURL: "/object/sign/receipt", error: null },
          ]);
        }
        return Response.json([
          { path: second, signedURL: "/object/sign/photo", error: null },
          { path: first, signedURL: null, error: "missing" },
        ]);
      }
      if (path === bucket + first || path === bucket + missingLink) {
        assert.equal(
          new Headers(init.headers).get("authorization"),
          "Bearer test-session",
        );
        return new Response(jpeg);
      }
      if (path === bucket + second)
        return Response.json({ message: "denied" }, { status: 403 });
      if (path === bucket + "invalid.jpg") return new Response("invalid");
      throw new Error("Unexpected request " + path);
    },
  },
});

let reports;
let expenses;
let photos;
let projects;
const signedPages = [];
before(async () => {
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (name === "@/data/private-photos") {
        return {
          url: new URL("../src/data/private-photos.ts", import.meta.url).href,
          shortCircuit: true,
        };
      }
      return name === "@/lib/supabase"
        ? { url: import.meta.url, shortCircuit: true }
        : next(name, context);
    },
  });
  try {
    photos = await import("../src/data/private-photos.ts");
    reports = await import("../src/data/daily-reports.ts");
    expenses = await import("../src/data/project-expenses.ts");
    projects = await import("../src/data/projects.ts");
  } finally {
    hooks.deregister();
  }
});

test("team project choices do not request any financial data", async () => {
  for (const admin of [true, false]) {
    assert.deepEqual(await projects.getTeamProjects("team", admin), [
      { id: "site", name: "Test", my_role: admin ? "owner_admin" : "worker" },
    ]);
  }
});

test("expense pages delay signing the extra receipt until it is requested", async () => {
  const page = await expenses.getProjectExpenses("large");
  assert.equal(page.expenses.length, 20);
  assert.equal(page.nextOffset, 20);
  assert.deepEqual(signedPages, []);
  const last = await expenses.getProjectExpenses("large", page.nextOffset);
  assert.deepEqual(
    last.expenses.map((row) => row.id),
    ["20"],
  );
  assert.equal(last.nextOffset, null);
  assert.deepEqual(signedPages, [["next-page.jpg"]]);
});

test("PDF reads the complete period, without signing or exposing any file", async () => {
  const rows = await reports.getExportRows(
    "export",
    "2026-12-01",
    "2026-12-31",
  );
  assert.equal(rows.length, 101);
  assert.equal(rows[100].work_description, "Puna 100");
  assert.equal(rows[100].photos, 1);
  assert.equal(JSON.stringify(rows).includes(first), false);
});

test("history preserves photo order and missing links without hiding other photos", async () => {
  const page = await reports.getDailyReports("site", 0);
  assert.deepEqual(page.reports[0].photos, [
    { path: first, url: null },
    {
      path: second,
      url: "https://example.invalid/storage/v1/object/sign/photo",
    },
  ]);
  assert.deepEqual(page.reports[1].photos, []);
});

test("pending expenses keep the right receipt even if signing fails or no file was attached", async () => {
  const { expenses: ledger, nextOffset } =
    await expenses.getProjectExpenses("site");
  assert.equal(nextOffset, null);
  assert.deepEqual(
    ledger.map((row) => row.receipt),
    [
      {
        path: receipt,
        url: "https://example.invalid/storage/v1/object/sign/receipt",
      },
      { path: missingLink, url: null },
      null,
    ],
  );
});

test("private download accepts report and receipt JPEGs without a MIME type and rejects invalid data", async (t) => {
  const original = globalThis.FileReader;
  t.after(() => {
    globalThis.FileReader = original;
  });
  globalThis.FileReader = class {
    async readAsDataURL(blob) {
      this.result =
        "data:application/octet-stream;base64," +
        Buffer.from(await blob.arrayBuffer()).toString("base64");
      this.onload();
    }
  };
  const { signal } = new AbortController();
  for (const path of [first, missingLink])
    assert.equal(
      await photos.downloadPrivatePhoto(path, signal),
      "data:image/jpeg;base64," + Buffer.from(jpeg).toString("base64"),
    );
  await assert.rejects(
    photos.downloadPrivatePhoto("invalid.jpg", signal),
    /JPEG/,
  );
});

test("denied photo access never falls back to a public URL", async () => {
  await assert.rejects(
    photos.downloadPrivatePhoto(second, new AbortController().signal),
    /nuk u shkarkua/,
  );
});
