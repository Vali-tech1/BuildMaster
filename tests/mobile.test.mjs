import assert from "node:assert/strict";
import { test } from "node:test";
import { portfolio } from "../src/utils/portfolio.ts";
import { periodFor, reportHtml } from "../src/utils/report-pdf.ts";

test("dashboard omits demo and inaccessible budgets and counts each overrun", () => {
  const result = portfolio([
    { budget: 8000, expenses: 9900, is_demo: true },
    { budget: null, expenses: null },
    { budget: 0, expenses: 0.1 },
    { budget: 0.3, expenses: 0.2 },
  ]);
  assert.deepEqual(result, {
    count: 2,
    over: 1,
    budget: 0.3,
    spent: 0.3,
    balance: 0,
    percent: 100,
  });
  assert.equal(portfolio([{ budget: 0, expenses: 1 }]).percent, null);
});
test("periods run Monday to Sunday and use local calendar months across year changes", () => {
  assert.deepEqual(periodFor("week", 0, new Date(2027, 0, 3)), {
    start: "2026-12-28",
    end: "2027-01-03",
  });
  assert.deepEqual(periodFor("month", -1, new Date(2024, 2, 31)), {
    start: "2024-02-01",
    end: "2024-02-29",
  });
  assert.deepEqual(periodFor("month", -1, new Date(2027, 0, 1)), {
    start: "2026-12-01",
    end: "2026-12-31",
  });
});
test("export escapes user text, preserves zero progress, excludes locations and file paths", () => {
  const report = {
    author: "<Arben>",
    issues: "<script>oops</script>",
    work_description: "Kati 1 & 2",
    report_date: "2026-12-27",
    progress_percent: 0,
    photos: 2,
    pin: "SECRET",
    photo_paths: ["PRIVATE"],
  };
  const html = reportHtml("Kulla <img>", true, "week", periodFor("week"), [
    report,
    { ...report, progress_percent: null },
  ]);
  assert.doesNotMatch(html, /<script>|<img>|SECRET|PRIVATE/);
  assert.match(html, /&lt;Arben&gt;/);
  assert.match(html, /Kati 1 &amp; 2/);
  assert.match(html, /<b>0%<\/b>/);
  assert.match(html, /DEMO/);
  assert.match(html, /<b>4<\/b>Foto/);
});
