import type { Session } from "@supabase/supabase-js";
import { merrSesioniAktual } from "@/data/hyrja";

export async function riktheSesioniIruajtur(): Promise<Session | null> {
  return merrSesioniAktual();
}
