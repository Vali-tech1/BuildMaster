import { test, before } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { randomUUID } from "node:crypto";

// Exercise the mobile storage workflow with asynchronous in-memory native adapters.
const files = new Map(),
  secrets = new Map();
let failRename = false;
export const Platform = { OS: "android" };
export const Paths = { document: "docs" };
export class Directory {
  constructor(...parts) {
    this.uri = parts.join("/");
  }
  create() {}
  get exists() {
    return true;
  }
  delete() {
    for (const name of files.keys())
      if (name.startsWith(this.uri + "/")) files.delete(name);
  }
}
export class File {
  constructor(path, name) {
    this.uri = name ? path.uri + "/" + name : path;
  }
  get exists() {
    return files.has(this.uri);
  }
  async write(bytes) {
    await Promise.resolve();
    files.set(this.uri, bytes);
  }
  async bytes() {
    return files.get(this.uri);
  }
  async move(dest) {
    await Promise.resolve();
    if (!this.exists || (failRename && this.uri.endsWith(".tmp")))
      throw Error("move failed");
    files.set(dest.uri, files.get(this.uri));
    files.delete(this.uri);
    this.uri = dest.uri;
  }
  delete() {
    files.delete(this.uri);
  }
}
export async function getItemAsync(k) {
  return secrets.get(k);
}
export async function setItemAsync(k, v) {
  secrets.set(k, v);
}
export async function deleteItemAsync(k) {
  secrets.delete(k);
}
export const AESEncryptionKey = {
  generate: async () => ({ encoded: async () => "mock" }),
  import: async () => ({}),
};
export const AESSealedData = { fromCombined: (b) => b };
export const aesEncryptAsync = async (bytes) => ({
  combined: async () => bytes,
});
export const aesDecryptAsync = async (bytes) => bytes;
let offline;
before(async () => {
  const hooks = registerHooks({
    resolve(name, ctx, next) {
      return [
        "expo-crypto",
        "react-native",
        "expo-file-system",
        "expo-secure-store",
      ].includes(name)
        ? { url: import.meta.url, shortCircuit: true }
        : next(name, ctx);
    },
  });
  try {
    offline = await import("../src/data/offline.ts");
  } finally {
    hooks.deregister();
  }
});
test("offline menu caches only reportable sites without financial fields", async () => {
  const user = randomUUID(),
    site = { id: "A", name: "Kulla", require_report_location: true };
  await offline.rememberSites(user, [
    { ...site, my_role: "worker", budget: 444 },
    { ...site, my_role: "finance" },
    { ...site, archived_at: "yesterday" },
  ]);
  assert.deepEqual(await offline.rememberedSites(user), [site]);
});
test("draft text and photos survive a failed replacement and are scoped to one login", async () => {
  const user = randomUUID(),
    second = randomUUID(),
    site = randomUUID();
  const draft = {
    id: randomUUID(),
    workDescription: "Punë në katin e parë",
    images: ["jpg"],
  };
  await offline.saveDraft(user, site, draft);
  assert.deepEqual(await offline.readDraft(user, site), draft);
  assert.equal(await offline.readDraft(second, site), null);
  failRename = true;
  try {
    await assert.rejects(
      offline.saveDraft(user, site, { ...draft, images: [] }),
      /move failed/,
    );
  } finally {
    failRename = false;
  }
  assert.deepEqual(await offline.readDraft(user, site), draft);
  await offline.saveDraft(second, site, draft);
  await offline.clearOfflineData(user);
  assert.equal(await offline.readDraft(user, site), null);
  assert.deepEqual(await offline.readDraft(second, site), draft);
  offline.deleteDraft(second, site);
  assert.equal(await offline.readDraft(second, site), null);
});
