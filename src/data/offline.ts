import { Platform } from "react-native";
import {
  AESEncryptionKey,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
} from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import type { SupabaseProject } from "@/data/supabaseProject.types";

export type OfflineSite = Pick<
  SupabaseProject,
  "id" | "name" | "require_report_location"
>;
export type ReportDraft = {
  id: string;
  reportDate: string;
  workDescription: string;
  progressInput: string;
  issues: string;
  images: string[];
};
export const supportsDrafts =
  Platform.OS === "android" || Platform.OS === "ios";

function folder(user: string) {
  if (!supportsDrafts || !/^[a-f0-9-]{36}$/i.test(user))
    throw new Error("Hyr në llogari në telefon.");
  return new Directory(Paths.document, "buildmaster-" + user);
}
const keyName = (user: string) => "bm.drafts." + user;
const keys = new Map<string, Promise<AESEncryptionKey>>();
async function getKey(user: string) {
  const saved = await SecureStore.getItemAsync(keyName(user));
  if (saved) return AESEncryptionKey.import(saved, "base64");
  const key = await AESEncryptionKey.generate();
  await SecureStore.setItemAsync(keyName(user), await key.encoded("base64"), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return key;
}
function encryptionKey(user: string) {
  const pending = keys.get(user);
  if (pending) return pending;
  const promise = getKey(user).finally(() => keys.delete(user));
  keys.set(user, promise);
  return promise;
}
function storage(user: string, name: string) {
  if (!/^[a-z0-9-]+$/i.test(name)) throw new Error("Projekt i pavlefshëm.");
  return new File(folder(user), name + ".bin");
}
async function write(user: string, name: string, data: unknown) {
  const target = storage(user, name);
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const sealed = await aesEncryptAsync(bytes, await encryptionKey(user), {
    additionalData: new TextEncoder().encode(name),
  });
  const encrypted = await sealed.combined();
  const dir = folder(user);
  dir.create({ intermediates: true, idempotent: true });
  const temp = new File(dir, name + ".tmp");
  await temp.write(encrypted);
  // Keep the previous version recoverable if replacing the file fails.
  const previous = new File(dir, name + ".bak");
  if (target.exists) {
    if (previous.exists) previous.delete();
    await new File(target.uri).move(previous);
  }
  await temp.move(target);
  if (previous.exists) previous.delete();
}
async function read<T>(user: string, name: string): Promise<T | null> {
  const target = storage(user, name);
  const file = target.exists ? target : new File(folder(user), name + ".bak");
  if (!file.exists) return null;
  const sealed = AESSealedData.fromCombined(await file.bytes());
  const bytes = await aesDecryptAsync(sealed, await encryptionKey(user), {
    additionalData: new TextEncoder().encode(name),
  });
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}
export function rememberSites(user: string, projects: SupabaseProject[]) {
  return write(
    user,
    "sites",
    projects
      .filter((p) => !p.archived_at && p.my_role !== "finance")
      .map(({ id, name, require_report_location }) => ({
        id,
        name,
        require_report_location,
      })),
  );
}
export async function rememberedSites(user: string) {
  return (await read<OfflineSite[]>(user, "sites")) ?? [];
}
export function saveDraft(user: string, site: string, draft: ReportDraft) {
  return write(user, site, draft);
}
export function readDraft(user: string, site: string) {
  return read<ReportDraft>(user, site);
}
export function deleteDraft(user: string, site: string) {
  const file = storage(user, site);
  for (const target of [
    file,
    new File(folder(user), site + ".bak"),
    new File(folder(user), site + ".tmp"),
  ])
    if (target.exists) target.delete();
}
export async function clearOfflineData(user: string) {
  if (!supportsDrafts) return;
  const dir = folder(user);
  if (dir.exists) dir.delete();
  await SecureStore.deleteItemAsync(keyName(user));
}
