import type { Session } from "@supabase/supabase-js";
import { merrSesioniAktual } from "@/data/hyrja";

export async function riktheSesioniIruajtur(): Promise<Session | null> {
  // Limit the UI wait without cancelling Supabase's token refresh.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new Error(
          "Sesioni po vonon. Kontrollo internetin dhe provo përsëri. Shërbimi i hyrjes mund të jetë përkohësisht i padisponueshëm.",
        ),
      );
    }, 10_000);
  });
  try {
    return await Promise.race([merrSesioniAktual(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
