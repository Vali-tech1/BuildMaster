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
    create role service_role;
    create schema extensions;
    create schema auth;
    create schema storage;
    grant usage on schema auth,storage,extensions to authenticated;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb,created_at timestamptz default now(),deleted_at timestamptz);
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
      await t.test(
        "five-character codes retain scope, expiry, email binding and the rolling attempt limit",
        async () => {
          const issue = (address = null, role = "worker") =>
            value(
              "select create_employee_code($1,$2,'Worker Test',$3,$4)",
              org,
              site,
              address,
              role,
            );
          const guest = crypto.randomUUID();
          await db.exec("reset role");
          await rows(
            "insert into auth.users(id,email) values($1,$2)",
            guest,
            guest + "@example.test",
          );
          await db.exec("set role authenticated");
          await login(owner);
          await assert.rejects(issue(null, "finance"));
          const unbound = await issue();
          const bound = await issue(guest + "@example.test", "site_supervisor");
          for (const short of [unbound, bound]) {
            assert.match(short, /^[A-HJ-NP-Z2-9]{5}$/);
            assert.match(short, /[A-Z]/);
            assert.match(short, /[2-9]/);
          }
          assert.notEqual(unbound, bound);
          const lifetimes = await rows(
            "select email is null as transferable, round(extract(epoch from expires_at-created_at))::int as seconds from organization_invitations where employee_name='Worker Test' order by seconds",
          );
          assert.deepEqual(lifetimes, [
            { transferable: true, seconds: 900 },
            { transferable: false, seconds: 604800 },
          ]);
          await login(worker);
          assert.equal(await accept(bound), null);
          await assert.rejects(issue());
          await assert.rejects(
            value(
              "select buildmaster_invite.accept_company_invitation($1)",
              unbound,
            ),
            /permission denied/,
          );
          await login(guest);
          for (let i = 0; i < 5; i++) assert.equal(await accept("00000"), null);
          await assert.rejects(accept(unbound), /attempt limit/);
          await db.exec("reset role");
          await rows(
            "update buildmaster_invite.attempts set times=array[now()-interval '16 minutes'] where user_id=$1",
            guest,
          );
          await db.exec("set role authenticated");
          await login(guest);
          assert.equal(await accept(" " + bound.toLowerCase() + " "), org);
          assert.equal(await accept(bound), null);
          assert.equal(
            await value(
              "select my_role from project_summary(array[$1]::uuid[])",
              site,
            ),
            "site_supervisor",
          );
          await login(owner);
          await value(
            "select revoke_invitation(id) from organization_invitations where employee_name='Worker Test' and email is null",
          );
          await login(guest);
          assert.equal(await accept(unbound), null);
          await login(owner);
          const workerCode = await issue();
          await login(guest);
          assert.equal(await accept(workerCode), org);
          assert.equal(
            await value(
              "select my_role from project_summary(array[$1]::uuid[])",
              site,
            ),
            "worker",
          );
          await login(owner);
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
      const expense = (receiptPath = null) =>
        value(
          "select create_project_expense($1,current_date,15.75,'labor','Ekipi','Puna',true,$2)",
          site,
          receiptPath,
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
        "mobile drafts, private notifications and reversible archive",
        async () => {
          await login(owner);
          const token = "ExpoPushToken[demo_phone_1234]";
          await value("select set_push_device($1,true)", token);
          await assert.rejects(rows("select * from push_devices"));
          await assert.rejects(value("select archive_project($1,true)", site));
          await login(worker);
          await assert.rejects(value("select archive_project($1,true)", site));
          const draft = crypto.randomUUID();
          const send = () =>
            value(
              "select submit_report_draft($1,$2,current_date,'Punë',null,null,'{}',null,null,null)",
              draft,
              site,
            );
          assert.equal(await send(), true);
          assert.equal(await send(), false);
          await db.exec("reset role");
          const event = await value(
            "select id from push_events where actor=$1 order by created_at desc limit 1",
            worker,
          );
          await db.exec("set role authenticated");
          const deliver = () =>
            rows("select * from claim_push_event($1)", event);
          await assert.rejects(deliver());
          await db.exec("set role service_role");
          assert.deepEqual(await deliver(), [
            { device: token, event_kind: "report" },
          ]);
          assert.deepEqual(await deliver(), []);
          await db.exec("set role authenticated");
          await login(owner);
          await value("select set_push_device($1,false)", token);
          await rows(
            "update projects set status='Completed' where id=$1",
            site,
          );
          await value("select archive_project($1,true)", site);
          await assert.rejects(expense(), /Archived/);
          await assert.rejects(
            value(
              "select create_daily_report($1,current_date,'Punë',null,null,'{}',null,null,null)",
              site,
            ),
            /Archived/,
          );
          await assert.rejects(
            rows("update projects set status='Delayed' where id=$1", site),
          );
          assert.equal(await canSee("daily_reports"), 4);
          await value("select archive_project($1,false)", site);
        },
      );
      await t.test(
        "supervisor submission, finance review, founder delegation and removal",
        async () => {
          await login(owner);
          await assign("site_supervisor");
          await login(worker);
          const receiptPath = worker + "/" + site + "/expenses/receipt.jpg";
          await rows(
            "insert into storage.objects values('daily-report-photos',$1)",
            receiptPath,
          );
          const bill = await expense(receiptPath);
          const visibleReceipt = () =>
            rows(
              "select name from storage.objects where bucket_id='daily-report-photos' and name=$1",
              receiptPath,
            );
          const review = () =>
            value("select review_project_expense($1,'approved',null)", bill);
          await assert.rejects(review());
          await login(other);
          assert.deepEqual(await visibleReceipt(), []);
          await login(owner);
          assert.equal(
            await value(
              "select receipt_path from project_expenses where id=$1 and status='submitted'",
              bill,
            ),
            receiptPath,
          );
          assert.deepEqual(await visibleReceipt(), [{ name: receiptPath }]);
          await assign("finance");
          await login(worker);
          assert.equal(await canSee("daily_reports"), 0);
          assert.deepEqual(await rows("select name from storage.objects"), [
            { name: receiptPath },
          ]);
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
          assert.deepEqual(await visibleReceipt(), []);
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
      await t.test(
        "deletion requires founder succession and preserves the site ledger",
        async () => {
          await login(owner);
          assert.equal(await value("select can_close_account()"), false);
          const close = () =>
            rows(
              "update auth.users set email=null,deleted_at=now() where id=$1",
              owner,
            );
          await db.exec("reset role");
          await assert.rejects(close(), /Transfer company ownership/);
          await db.exec("set role authenticated");
          const transfer = () =>
            value("select transfer_founder($1,$2)", org, other);
          await assert.rejects(transfer());
          await value(
            "select manage_company_member($1,$2,'owner_admin')",
            org,
            other,
          );
          await transfer();
          assert.equal(await value("select can_close_account()"), true);
          await value(
            "select set_push_device($1,true)",
            "ExpoPushToken[old_device_1234]",
          );
          await db.exec("reset role");
          await close();
          assert.equal(
            await value(
              "select count(*)::int from push_devices where user_id=$1",
              owner,
            ),
            0,
          );
          assert.equal(
            await value(
              "select count(*)::int from profiles where user_id=$1",
              owner,
            ),
            0,
          );
          await db.exec("set role authenticated");
          assert.equal(await canSee("projects"), 0);
          await login(other);
          assert.equal(await value("select is_company_founder($1)", org), true);
          assert.equal(await canSee("project_expenses"), 1);
        },
      );
    },
  );
