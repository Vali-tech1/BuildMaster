import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test, before, after } from "node:test";

// Run both handlers against local stand-ins. No cloud calls or real accounts.
let push, close, handler;
const removed = [];
let founderReady = false;
const prior = globalThis.Deno;
export function createClient() {
  return {
    auth: {
      getUser: async () => ({
        data: { user: { id: "caller", email: "demo@example.test" } },
      }),
      signInWithPassword: async ({ password }) =>
        password === "test-password"
          ? { data: { user: { id: "caller" } } }
          : { error: true },
      admin: {
        deleteUser: async (...args) => {
          removed.push(args);
          return { error: null };
        },
      },
    },
    rpc: async (name) =>
      name === "can_close_account"
        ? { data: founderReady }
        : { data: [{ device: "demo-phone", event_kind: "expense" }] },
  };
}
before(async () => {
  globalThis.Deno = {
    serve: (fn) => {
      handler = fn;
    },
    env: {
      get: (key) =>
        key === "SITE_PUSH_SECRET" ? "local-test-value" : undefined,
    },
  };
  const hooks = registerHooks({
    resolve(name, ctx, next) {
      return name.startsWith("npm:@supabase/")
        ? { url: import.meta.url, shortCircuit: true }
        : next(name, ctx);
    },
  });
  try {
    await import("../supabase/functions/site-push/index.ts");
    push = handler;
    await import("../supabase/functions/delete-account/index.ts");
    close = handler;
  } finally {
    hooks.deregister();
  }
});
after(() => {
  globalThis.Deno = prior;
});
function request(body, headers = {}) {
  return new Request("https://example.invalid", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}
test("account closure requires confirmation, succession and password, and applies to the caller only", async () => {
  const body = {
    confirm: "FSHI",
    password: "test-password",
    id: "someone-else",
  };
  const headers = { Authorization: "Bearer test" };
  assert.equal((await close(request(body))).status, 401);
  assert.equal(
    (await close(request({ ...body, confirm: "" }, headers))).status,
    400,
  );
  assert.equal((await close(request(body, headers))).status, 409);
  founderReady = true;
  assert.equal(
    (await close(request({ ...body, password: "typo" }, headers))).status,
    403,
  );
  assert.deepEqual(removed, []);
  assert.equal((await close(request(body, headers))).status, 200);
  assert.deepEqual(removed, [["caller", true]]);
});
test("only the configured webhook can send a generic notification to a server-selected device", async (t) => {
  const event = {
    type: "INSERT",
    schema: "public",
    table: "push_events",
    record: { id: "event", device: "other", name: "Private site", amount: 123 },
  };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(JSON.parse(options.body));
    return Response.json({ data: [{ status: "ok" }] });
  });
  assert.equal((await push(request(event))).status, 403);
  assert.equal(calls.length, 0);
  assert.equal(
    (await push(request(event, { "x-site-secret": "local-test-value" })))
      .status,
    200,
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0].to, "demo-phone");
  assert.doesNotMatch(JSON.stringify(calls), /Private site|123|other/);
});
