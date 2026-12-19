import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import type { Database } from "@/data/supabaseProject.types";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

export const supabaseConfigError = !supabaseUrl
  ? "Supabase URL mungon. Plotëso EXPO_PUBLIC_SUPABASE_URL në .env."
  : !supabaseAnonKey
    ? "Çelësi publik Supabase mungon. Plotëso EXPO_PUBLIC_SUPABASE_ANON_KEY në .env."
    : null;

export const supabase =
  !(Platform.OS === "web" && typeof window === "undefined") &&
  supabaseUrl &&
  supabaseAnonKey
    ? createClient<Database>(supabaseUrl, supabaseAnonKey, {
        auth: {
          storage: AsyncStorage,
          persistSession: true,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      })
    : null;

if (supabase) {
  const updateAutoRefresh = (state: string) => {
    if (state === "active") {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  };

  updateAutoRefresh(AppState.currentState ?? "background");
  AppState.addEventListener("change", updateAutoRefresh);
}
