import type { DailyReport } from "@/data/supabaseProject.types";

export type PdfReport = Pick<
  DailyReport,
  "report_date" | "work_description" | "progress_percent" | "issues"
> & { author: string; photos: number };
export type Interval = "week" | "month";

export function periodFor(interval: Interval, offset = 0, now = new Date()) {
  const year = now.getFullYear(),
    month = now.getMonth(),
    day = now.getDate();
  const monday = day - ((now.getDay() + 6) % 7) + offset * 7;
  const date = (m: number, d: number) =>
    new Date(Date.UTC(year, m, d)).toISOString().slice(0, 10);
  return interval === "week"
    ? { start: date(month, monday), end: date(month, monday + 6) }
    : { start: date(month + offset, 1), end: date(month + offset + 1, 0) };
}
export function displayDay(value: string) {
  return value.split("-").reverse().join(".");
}
function escapeText(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
export function reportHtml(
  name: string,
  demo: boolean,
  interval: Interval,
  range: { start: string; end: string },
  rows: PdfReport[],
) {
  const last = rows
    .filter((r) => r.progress_percent !== null)
    .at(-1)?.progress_percent;
  const count = rows.reduce((total, r) => total + r.photos, 0);
  return `<!doctype html><html lang="sq"><head><meta charset="utf-8">
  <title>BuildMaster · ${escapeText(name)}</title>
  <style>
  @page{size:A4;margin:16mm 15mm}
  body{margin:0;font:11pt/1.5 Arial,sans-serif;color:#152e46;overflow-wrap:anywhere}
  header{border-top:5px solid #167d71;padding-top:12px;font-size:10pt;letter-spacing:1px;font-weight:bold;color:#16675e}
  h1{font-size:22pt;line-height:1.15;margin:20px 0 6px}
  small{color:#496277;font-size:10pt}
  table{width:100%;border-collapse:collapse;margin:22px 0;border-block:1px solid #9ab5c6}
  td{padding:12px 8px;width:33%;vertical-align:top}
  b{font-size:16pt;display:block}
  section{padding:14px 0;border-bottom:1px solid #ccd7df;break-inside:avoid}
  h2{font-size:11pt;margin:0 0 6px;break-after:avoid}
  p{white-space:pre-wrap;margin:5px 0;orphans:3;widows:3}
  aside{color:#8a4618;white-space:pre-wrap;border-left:3px solid #d79952;padding-left:10px;margin:10px 0}
  footer{font-size:9pt;margin-top:22px;color:#53697a}
  </style></head><body>
  <header>BUILDMASTER &nbsp; / &nbsp; RAPORT ${interval === "week" ? "JAVOR" : "MUJOR"}${demo ? " &nbsp; / &nbsp; DEMO" : ""}</header>
  <h1>${escapeText(name)}</h1>
  <small>${displayDay(range.start)} – ${displayDay(range.end)}</small>
  <table><tr><td><b>${rows.length}</b>Raporte ditore</td><td><b>${last == null ? "—" : last + "%"}</b>Progresi i fundit</td><td><b>${count}</b>Foto të regjistruara</td></tr></table>
  ${rows
    .map(
      (
        row,
      ) => `<section><h2>${displayDay(row.report_date)} &nbsp; · &nbsp; ${escapeText(row.author)}</h2>
  <p>${escapeText(row.work_description)}</p>
  ${row.issues ? `<aside>Probleme / vonesa · ${escapeText(row.issues)}</aside>` : ""}
  <small>Progresi ${row.progress_percent === null ? "—" : row.progress_percent + "%"} &nbsp; · &nbsp; Foto ${row.photos}</small></section>`,
    )
    .join("")}
  <footer>Progresi i fundit i raportuar në këtë periudhë. Fotografitë dhe koordinatat ruhen vetëm në aplikacion.</footer>
  </body></html>`;
}
