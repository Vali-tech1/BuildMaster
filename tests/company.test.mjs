import { upgradeSQL } from "../scripts/upgrade.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

// Only simulate the Supabase-provided schemas. Run the real application migrations and RLS.
for (const upgrade of [false, true])
  test(
    upgrade
      ? "Upgrade from previous deployment"
      : "BuildMaster company and site lifecycle",
    async (t) => {
      const db = new PGlite({ extensions: { pgcrypto } });
      t.after(() => db.close());
      const rows = async (sql, ...params) => (await db.query(sql, params)).rows;
      const value = async (sql, ...params) =>
        Object.values((await rows(sql, ...params))[0])[0];
      await db.exec(`
    create role anon;
    create role authenticated;
    create schema extensions;
    create schema auth;
    create schema storage;
    grant usage on schema auth,storage,extensions to authenticated;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb,created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable security definer as $$ select jsonb_build_object('email',email) from auth.users where id=auth.uid() $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text primary key);
    alter table storage.objects enable row level security;
    grant select,insert,delete on storage.objects to authenticated;
    create function storage.foldername(text) returns text[] language sql as $$ select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;
  `);
      const check = async () =>
        (
          await rows(readFileSync("supabase/check-installation.sql", "utf8"))
        )[0];
      for (const name of readdirSync("supabase/migrations")
        .filter((n) => n.endsWith(".sql"))
        .sort()) {
        if (upgrade && name >= "20261214190000") {
          const legacy = crypto.randomUUID();
          await rows(
            "insert into auth.users(id,email) values($1,'legacy@example.test')",
            legacy,
          );
          const project = await value(
            "insert into projects(name,pronari_id,expenses) values('Legacy',$1,74) returning id",
            legacy,
          );
          await rows(
            "insert into daily_reports(project_id,author_id,work_description,expenses) values($1,$2,'Legacy report',74)",
            project,
            legacy,
          );
          const sql = readFileSync(
            "supabase/upgrade-existing.sql",
            "utf8",
          ).replaceAll("\r\n", "\n");
          assert.ok(
            sql === upgradeSQL().replaceAll("\r\n", "\n"),
            "Run npm run db:prepare",
          );
          const before = await check();
          assert.ok(before.missing_tables.includes("organizations"));
          assert.equal(before.private_jpeg_bucket, true);
          await t.test(
            "rollback preserves legacy reports if verification fails",
            async () => {
              const withBadGrant = sql.replace(
                "do $verify$",
                () =>
                  "grant select on public.daily_reports to anon;\ndo $verify$",
              );
              await assert.rejects(
                db.exec(withBadGrant),
                /BuildMaster verification failed/,
              );
              await db.exec("rollback");
              assert.deepEqual(await check(), before);
              assert.equal(
                await value(
                  "select work_description from daily_reports where project_id=$1",
                  project,
                ),
                "Legacy report",
              );
            },
          );
          await db.exec(sql);
          const after = await check();
          for (const key of ["projects", "reports", "stored_files"])
            assert.equal(after[key], before[key]);
          await db.exec("set role authenticated");
          await value("select set_config('request.uid',$1,false)", legacy);
          assert.equal(
            await value("select organization_role from get_my_organizations()"),
            "owner_admin",
          );
          assert.equal(
            await value("select work_description from daily_reports"),
            "Legacy report",
          );
          assert.equal(
            Number(
              await value(
                "select expenses from get_project_financials(array[$1]::uuid[])",
                project,
              ),
            ),
            74,
          );
          await assert.rejects(rows("select expenses from daily_reports"));
          await db.exec("reset role");
          break;
        }
        try {
          await db.exec(readFileSync("supabase/migrations/" + name, "utf8"));
        } catch (e) {
          throw new Error(
            name + " " + e.message + " " + e.where + " " + e.position,
          );
        }
      }
      await t.test("installed API, private bucket and RLS", async () => {
        const result = await check();
        assert.equal(result.private_jpeg_bucket, true);
        for (const key of [
          "missing_tables",
          "anonymous_tables",
          "tables_without_rls",
          "missing_or_misconfigured_functions",
        ])
          assert.equal(
            result[key],
            null,
            key + " " + JSON.stringify(result[key]),
          );
      });
      const [owner, worker, other] = [
        crypto.randomUUID(),
        crypto.randomUUID(),
        crypto.randomUUID(),
      ];
      for (const id of [owner, worker, other])
        await rows(
          "insert into auth.users(id,email) values($1,$2)",
          id,
          id + "@example.test",
        );
      await db.exec("set role authenticated");
      const login = (id) =>
        value("select set_config('request.uid',$1,false)", id);
      await login(owner);
      const org = await value("select create_organization('Kantieri')");
      const second = await value("select create_organization('Prova')");
      const choose = (id) => value("select set_default_organization($1)", id);
      const add = (id) =>
        value(
          "select add_project($1,'Kulla',null,null,'Planned',0,2500,true)",
          id,
        );
      await t.test(
        "company switching in both directions and explicit project ownership",
        async () => {
          await choose(second);
          await choose(org);
          assert.equal(await value("select current_organization_id()"), org);
          assert.equal(
            (await rows("select * from get_my_organizations()")).length,
            2,
          );
        },
      );
      const site = await add(org);
      const invite = () =>
        value(
          "select create_company_invitation($1,$2,null,null,'worker','code')",
          org,
          site,
        );
      const accept = (code) =>
        value("select accept_company_invitation($1)", code);
      await t.test(
        "named worker, verified address, project assignment and cancellation",
        async () => {
          await value("select rename_company($1,'Ekipi A')", org);
          assert.equal(
            await value(
              "select organization_name from get_my_organizations() where organization_id=$1",
              org,
            ),
            "Ekipi A",
          );
          const issue = () =>
            value(
              "select register_employee($1,$2,'Arta Test',$3,'site_supervisor')",
              org,
              site,
              other + "@example.test",
            );
          const cancelled = await issue();
          await value(
            "select revoke_invitation(id) from organization_invitations where employee_name='Arta Test'",
          );
          const personal = await issue();
          await login(worker);
          await assert.rejects(accept(personal), /different email/);
          await login(other);
          await assert.rejects(accept(cancelled), /invalid/);
          assert.equal(await accept(personal), org);
          await assert.rejects(
            rows("select * from get_organization_members($1,$2)", org, site),
          );
          await login(owner);
          const record = (
            await rows(
              "select * from get_organization_members($1,$2) where user_id=$3",
              org,
              site,
              other,
            )
          )[0];
          assert.equal(record.display_name, "Arta Test");
          assert.equal(record.project_role, "site_supervisor");
          await value(
            "select manage_company_member($1,$2,'remove')",
            org,
            other,
          );
        },
      );
      const code = await invite();
      await t.test("cancelled and single-use invitations", async () => {
        await login(worker);
        assert.equal(await accept(code), org);
        await assert.rejects(accept(code));
        await assert.rejects(invite());
        await assert.rejects(add(org));
        assert.equal(
          await value(
            "select my_role from project_summary(array[$1]::uuid[])",
            site,
          ),
          "worker",
        );
        await assert.rejects(rows("select budget from projects"));
        assert.deepEqual(
          await rows(
            "select * from get_project_financials(array[$1]::uuid[])",
            site,
          ),
          [],
        );
      });
      const path = worker + "/" + site + "/work-01.jpg";
      const report = (lat = 42, file = path, days = 0) =>
        value(
          "select create_daily_report($1,current_date-$2::int,'Betonim', $3,null,array[$4]::text[],$5,21,8)",
          site,
          days,
          days ? 12 : 35,
          file,
          lat,
        );
      const canSee = async (table) =>
        (await rows("select 1 from " + table)).length;
      const assign = (role) =>
        value("select assign_project_member($1,$2,$3)", site, worker, role);
      const location = () =>
        value("select set_report_location_required($1,false)", site);
      const manage = (action) =>
        value(
          "select manage_company_member($1,$2,$3,$4)",
          org,
          worker,
          action,
          site,
        );
      const expense = () =>
        value(
          "select create_project_expense($1,current_date,15.75,'labor','Ekipi','Puna',true,null)",
          site,
        );
      await t.test(
        "photos, mandatory GPS, progress, evidence and role restrictions",
        async () => {
          await assert.rejects(location());
          await assert.rejects(expense());
          await assert.rejects(manage("owner_admin"));
          await assert.rejects(report(), /Missing photo/);
          await rows(
            "insert into storage.objects values('daily-report-photos',$1)",
            path,
          );
          await assert.rejects(report(null), /Location required/);
          await assert.rejects(report(94));
          assert.equal(await canSee("daily_reports"), 0);
          await report();
          await report(42, path, 1);
          assert.equal(await value("select progress from projects"), 35);
          assert.equal(await canSee("report_locations"), 2);
          await rows("delete from storage.objects where name=$1", path);
          assert.equal(await canSee("storage.objects"), 1);
          await login(other);
          for (const table of [
            "report_locations",
            "projects",
            "daily_reports",
            "storage.objects",
          ])
            assert.equal(await canSee(table), 0);
          await login(owner);
          assert.equal(await canSee("report_locations"), 2);
          const c = await invite();
          await login(other);
          await accept(c);
          assert.equal(
            await value(
              "select display_name from project_contributors($1,array[$2]::uuid[])",
              site,
              worker,
            ),
            worker,
          );
          assert.equal(await canSee("daily_reports"), 2);
          assert.equal(await canSee("report_locations"), 0);
          await login(owner);
          await location();
          await assert.rejects(report(), /Location disabled/);
          await value(
            "select create_daily_report($1,current_date,'Punimet',null,null,'{}',null,null,null)",
            site,
          );
        },
      );
      await t.test(
        "supervisor submission, finance review, founder delegation and removal",
        async () => {
          await login(owner);
          await assign("site_supervisor");
          await login(worker);
          const bill = await expense();
          const review = () =>
            value("select review_project_expense($1,'approved',null)", bill);
          await assert.rejects(review());
          await login(owner);
          await assign("finance");
          await login(worker);
          assert.equal(await canSee("daily_reports"), 0);
          assert.equal(await canSee("storage.objects"), 0);
          await review();
          await assert.rejects(review());
          assert.equal(
            Number(
              await value(
                "select expenses from get_project_financials(array[$1]::uuid[])",
                site,
              ),
            ),
            15.75,
          );
          await login(owner);
          await manage("unassign");
          await login(worker);
          assert.equal(await canSee("projects"), 0);
          await login(owner);
          await manage("owner_admin");
          await login(worker);
          assert.equal(await canSee("projects"), 1);
          await assert.rejects(
            value("select manage_company_member($1,$2,'remove')", org, owner),
          );
          await login(owner);
          await manage("member");
          await assign("project_manager");
          await manage("remove");
          await login(worker);
          assert.equal(await canSee("projects"), 0);
          assert.equal(
            (await rows("select * from get_my_organizations()")).length,
            0,
          );
        },
      );
    },
  );
