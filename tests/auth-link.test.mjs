import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { before, test } from "node:test";

export const supabaseConfigError = null;
const sessions = [];
export const supabase = {
  auth: {
    async setSession(tokens) {
      sessions.push(tokens);
      return { error: null };
    },
  },
};
let auth;
before(async () => {
  const hooks = registerHooks({
    resolve(name, context, next) {
      return name === "@/lib/supabase"
        ? { url: import.meta.url, shortCircuit: true }
        : next(name, context);
    },
  });
  try {
    auth = await import("../src/data/hyrja.ts");
  } finally {
    hooks.deregister();
  }
});

test("only the configured login route accepts auth parameters", () => {
  for (const target of [
    "projektiim://hyrja",
    "exp://localhost:8081/--/hyrja",
    "https://example.test/hyrja",
  ]) {
    assert.ok(auth.isAuthCallback(target + "?code=test", target));
    assert.ok(auth.isAuthCallback(target + "/#error=expired", target));
    assert.equal(auth.isAuthCallback(target + "?reset=1", target), false);
    assert.equal(
      auth.isAuthCallback(target + "/other?code=test", target),
      false,
    );
    assert.equal(
      auth.isAuthCallback("https://other.test/hyrja?code=test", target),
      false,
    );
  }
});

test("invitation query and recovery fragment survive mobile URL parsing", async () => {
  const url =
    "projektiim://hyrja?invite_code=ABC12#type=recovery&access_token=test&refresh_token=refresh";
  assert.ok(auth.isAuthCallback(url, "projektiim://hyrja"));
  assert.equal(auth.getInvitationCodeFromAuthUrl(url), "ABC12");
  assert.equal(await auth.trajtoLidhjenAuth(url), "recovery");
  assert.deepEqual(sessions, [
    { access_token: "test", refresh_token: "refresh" },
  ]);
});

test("an expired or incomplete link does not create a session", async () => {
  const count = sessions.length;
  await assert.rejects(
    auth.trajtoLidhjenAuth(
      "projektiim://hyrja#error=denied&error_code=otp_expired",
    ),
    /skaduar/,
  );
  assert.equal(
    await auth.trajtoLidhjenAuth("projektiim://hyrja#access_token=alone"),
    null,
  );
  assert.equal(sessions.length, count);
});
