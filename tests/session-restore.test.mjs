import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { before, test } from "node:test";

let readSession;
export const merrSesioniAktual = () => readSession();
let restore;
before(async () => {
  const hooks = registerHooks({
    resolve(name, context, next) {
      return name === "@/data/hyrja"
        ? { url: import.meta.url, shortCircuit: true }
        : next(name, context);
    },
  });
  try {
    restore = (await import("../src/data/hyrja-offline.ts"))
      .riktheSesioniIruajtur;
  } finally {
    hooks.deregister();
  }
});

test("a stalled session read times out and a new attempt succeeds", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pending = Promise.withResolvers();
  readSession = () => pending.promise;
  const first = restore();
  const failure = assert.rejects(first, /Sesioni po vonon/);
  t.mock.timers.tick(10_000);
  await failure;

  const session = { user: { id: "test" } };
  readSession = async () => session;
  assert.equal(await restore(), session);
  pending.resolve(null);
  await assert.rejects(first, /Sesioni po vonon/);
});

test("no stored session opens login and genuine errors are preserved", async () => {
  readSession = async () => null;
  assert.equal(await restore(), null);
  readSession = async () => {
    throw new Error("storage unavailable");
  };
  await assert.rejects(restore(), /storage unavailable/);
});
