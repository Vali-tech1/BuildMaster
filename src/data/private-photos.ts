import { supabase, supabaseConfigError } from "@/lib/supabase";

export const PHOTO_BUCKET = "daily-report-photos";
export const PHOTO_MAX_BYTES = 8 * 1024 * 1024;
export const PHOTO_URL_TTL_SECONDS = 60 * 60;

export type PrivatePhotoSource = { path: string; url: string | null };

function getSupabase() {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? "Supabase is not configured.");
  }

  return supabase;
}

export async function getPrivatePhotoLinks(photoPaths: string[]) {
  const paths = [...new Set(photoPaths)];
  const links = new Map<string, string>();
  if (paths.length) {
    const { data: urls } = await getSupabase()
      .storage.from(PHOTO_BUCKET)
      .createSignedUrls(paths, PHOTO_URL_TTL_SECONDS);
    for (const url of urls ?? [])
      if (url.path && url.signedUrl && !url.error)
        links.set(url.path, url.signedUrl);
  }
  return links;
}

// If the signed link fails, read the same private object with the current session.
export async function downloadPrivatePhoto(path: string, signal: AbortSignal) {
  const { data, error } = await getSupabase()
    .storage.from(PHOTO_BUCKET)
    .download(path, {}, { signal });
  if (error || signal.aborted || !data.size || data.size > PHOTO_MAX_BYTES) {
    throw new Error("Fotografia nuk u shkarkua.");
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      // Some native Blob readers omit the MIME type. Verify the JPEG bytes.
      if (
        typeof result === "string" &&
        /^data:[^,]*;base64,\/9j\//.test(result)
      ) {
        resolve(
          "data:image/jpeg;base64," + result.slice(result.indexOf(",") + 1),
        );
      } else {
        reject(new Error("Fotografia nuk është JPEG."));
      }
    };
    reader.onerror = () => reject(new Error("Fotografia nuk u lexua."));
    reader.readAsDataURL(data);
  });
}
