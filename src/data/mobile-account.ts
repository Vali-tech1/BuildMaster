import Constants, { ExecutionEnvironment } from "expo-constants";
import { isDevice } from "expo-device";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { supabase } from "@/lib/supabase";
import { clearOfflineData } from "@/data/offline";

const native = Platform.OS === "android" || Platform.OS === "ios";
const tokenKey = (user: string) => "bm.push." + user;
export async function hasNotifications(user: string) {
  return native && Boolean(await SecureStore.getItemAsync(tokenKey(user)));
}
async function deviceRegistration(token: string, enabled: boolean) {
  if (!supabase) throw new Error("Lidhja mungon.");
  const { error } = await supabase.rpc("set_push_device", {
    p_token: token,
    p_enabled: enabled,
  });
  if (error)
    throw new Error(
      "Njoftimet nuk u ndryshuan. Kontrollo lidhjen dhe migrimin në Supabase.",
    );
}
export async function disableNotifications(user: string) {
  if (!native) return;
  const token = await SecureStore.getItemAsync(tokenKey(user));
  if (!token) return;
  await deviceRegistration(token, false);
  await SecureStore.deleteItemAsync(tokenKey(user));
}
export async function prepareNotifications() {
  if (
    !native ||
    !isDevice ||
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient
  )
    return;
  const notifications = await import("expo-notifications");
  notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}
export async function enableNotifications(user: string) {
  const projectId =
    Constants.easConfig?.projectId ??
    Constants.expoConfig?.extra?.eas?.projectId;
  if (
    !native ||
    !isDevice ||
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    !projectId
  )
    throw new Error(
      "Njoftimet kërkojnë BuildMaster të instaluar në telefon me konfigurimin EAS.",
    );
  const notifications = await import("expo-notifications");
  if (Platform.OS === "android")
    await notifications.setNotificationChannelAsync("site", {
      name: "Aktiviteti i kantierit",
      importance: notifications.AndroidImportance.DEFAULT,
    });
  const permission = await notifications.requestPermissionsAsync();
  if (!permission.granted)
    throw new Error("Lejo njoftimet te cilësimet e telefonit.");
  const token = (await notifications.getExpoPushTokenAsync({ projectId })).data;
  const previous = await SecureStore.getItemAsync(tokenKey(user));
  if (previous && previous !== token) await deviceRegistration(previous, false);
  await deviceRegistration(token, true);
  try {
    await SecureStore.setItemAsync(tokenKey(user), token);
  } catch {
    await deviceRegistration(token, false);
    throw new Error("Pajisja nuk u regjistrua.");
  }
}
export async function closeAccount(user: string, password: string) {
  if (!supabase) throw new Error("Lidhja mungon.");
  const ready = await supabase.rpc("can_close_account");
  if (ready.error)
    throw new Error("Fshirja nuk është aktivizuar ose mungon lidhja.");
  if (!ready.data)
    throw new Error(
      "Je themelues me ekip aktiv. Te Ekipi → Stafi zgjidh një administrator dhe transfero pronësinë për secilën kompani aktive.",
    );
  const { data, error } = await supabase.functions.invoke<{ code: string }>(
    "delete-account",
    { body: { confirm: "FSHI", password } },
  );
  if (error || data?.code !== "deleted") {
    if (error?.context?.status === 403)
      throw new Error("Fjalëkalimi nuk u verifikua.");
    throw new Error(
      "Nuk morëm konfirmim të fshirjes. Kontrollo lidhjen dhe gjendjen e llogarisë para riprovës.",
    );
  }
  const cleanup = await Promise.allSettled([
    clearOfflineData(user),
    native ? SecureStore.deleteItemAsync(tokenKey(user)) : Promise.resolve(),
  ]);
  const { error: signout } = await supabase.auth.signOut({ scope: "local" });
  if (signout || cleanup.some((r) => r.status === "rejected"))
    throw new Error(
      "Llogaria u fshi. Pastro të dhënat e aplikacionit në këtë pajisje.",
    );
}
