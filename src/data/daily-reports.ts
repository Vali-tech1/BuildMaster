import { supabase, supabaseConfigError } from "@/lib/supabase";
import type { DailyReport } from "@/data/supabaseProject.types";

const PHOTO_BUCKET = "daily-report-photos";
const PHOTO_MAX_BYTES = 8 * 1024 * 1024;
const PHOTO_URL_TTL_SECONDS = 60 * 60;

export type DailyReportPhotoUpload = {
  base64: string;
};

export type ReportPin = {
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
};
export type DailyReportWithPhotos = DailyReport & {
  pin: ReportPin | null;
  photoUrls: string[];
  authorName: string;
};

function getSupabase() {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? "Supabase is not configured.");
  }

  return supabase;
}

function getErrorMessage(cause: unknown) {
  return cause instanceof Error ? cause.message : "Ndodhi një gabim.";
}

function decodeBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

function getBase64ByteLength(value: string) {
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  return Math.floor((value.length * 3) / 4) - padding;
}

async function removeUploadedPhotos(paths: string[]) {
  if (paths.length === 0) {
    return;
  }

  const { error } = await getSupabase()
    .storage.from(PHOTO_BUCKET)
    .remove(paths);
  if (error) {
    throw new Error(`Nuk u hoqën fotot e ngarkuara: ${error.message}`);
  }
}

async function rollbackPhotos(paths: string[], cause: unknown): Promise<never> {
  try {
    await removeUploadedPhotos(paths);
  } catch (cleanupCause) {
    throw new Error(
      `${getErrorMessage(cause)} Pastrimi i fotove dështoi: ${getErrorMessage(cleanupCause)}`,
    );
  }

  throw cause instanceof Error ? cause : new Error(getErrorMessage(cause));
}

export async function getDailyReports(
  projectId: string,
  offset: number,
  pageSize = 20,
): Promise<{ reports: DailyReportWithPhotos[]; hasMore: boolean }> {
  const client = getSupabase();
  const { data, error } = await client
    .from("daily_reports")
    .select(
      "id,project_id,author_id,report_date,work_description,progress_percent,issues,photo_paths,created_at",
    )
    .eq("project_id", projectId)
    .order("report_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + pageSize);

  if (error) {
    throw new Error(`Raportet nuk u ngarkuan: ${error.message}`);
  }

  const pins = new Map<string, ReportPin>();
  if (data.length) {
    const { data: locations, error: pinError } = await client
      .from("report_locations")
      .select("report_id,latitude,longitude,accuracy_m")
      .in(
        "report_id",
        data.slice(0, pageSize).map((r) => r.id),
      );
    if (pinError)
      throw new Error("Vendndodhjet nuk u ngarkuan. Provo përsëri.");
    for (const location of locations) pins.set(location.report_id, location);
  }
  const authorIds = [
    ...new Set(data.slice(0, pageSize).map((report) => report.author_id)),
  ];
  const authorNames = new Map<string, string>();
  if (authorIds.length > 0) {
    const { data: profiles, error: profilesError } = await client.rpc(
      "project_contributors",
      { p_project: projectId, p_users: authorIds },
    );
    if (profilesError) {
      throw new Error(`Autorët nuk u ngarkuan: ${profilesError.message}`);
    }
    for (const profile of profiles)
      authorNames.set(profile.user_id, profile.display_name);
  }

  const hasMore = data.length > pageSize;
  const page = data.slice(0, pageSize);
  const paths = [...new Set(page.flatMap((r) => r.photo_paths))];
  const links = new Map<string, string>();
  if (paths.length) {
    const { data: urls } = await client.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(paths, PHOTO_URL_TTL_SECONDS);
    for (const url of urls ?? [])
      if (url.path && url.signedUrl && !url.error)
        links.set(url.path, url.signedUrl);
  }
  const reports = page.map((report) => ({
    ...report,
    pin: pins.get(report.id) ?? null,
    photoUrls: report.photo_paths.flatMap((path) => links.get(path) ?? []),
    authorName: authorNames.get(report.author_id) ?? "Anëtar i ekipit",
  }));
  return { reports, hasMore };
}

export async function createDailyReport(input: {
  projectId: string;
  reportDate: string;
  workDescription: string;
  progressPercent: number | null;
  pin: ReportPin | null;
  issues: string | null;
  photos: DailyReportPhotoUpload[];
}): Promise<void> {
  const client = getSupabase();

  if (input.photos.length > 5) {
    throw new Error("Raporti lejon deri në pesë fotografi.");
  }

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError) {
    throw new Error(`Llogaria nuk u verifikua: ${userError.message}`);
  }
  if (!userData.user) {
    throw new Error("Hyr në llogari para raportimit.");
  }

  const uploadedPaths: string[] = [];

  try {
    for (const [index, photo] of input.photos.entries()) {
      if (!photo.base64) {
        throw new Error("Fotografia nuk u lexua. Zgjidhe përsëri.");
      }

      if (getBase64ByteLength(photo.base64) > PHOTO_MAX_BYTES) {
        throw new Error("Çdo fotografi duhet të jetë nën 8 MB.");
      }

      const path = `${userData.user.id}/${input.projectId}/${Date.now()}-${index}-${Math.random().toString(36).slice(2, 10)}.jpg`;
      const { error: uploadError } = await client.storage
        .from(PHOTO_BUCKET)
        .upload(path, decodeBase64(photo.base64).buffer, {
          contentType: "image/jpeg",
          cacheControl: String(PHOTO_URL_TTL_SECONDS),
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Fotoja nuk u ngarkua: ${uploadError.message}`);
      }

      uploadedPaths.push(path);
    }

    const { error } = await client.rpc("create_daily_report", {
      p_project_id: input.projectId,
      p_report_date: input.reportDate,
      p_work_description: input.workDescription,
      p_progress_percent: input.progressPercent,
      p_lat: input.pin?.latitude ?? null,
      p_lng: input.pin?.longitude ?? null,
      p_accuracy: input.pin?.accuracy_m ?? null,
      p_issues: input.issues,
      p_photo_paths: uploadedPaths,
    });

    if (error) {
      throw new Error(
        error.message.startsWith("Location")
          ? "Rregulli i vendndodhjes ndryshoi. Hape projektin përsëri."
          : "Raporti nuk u ruajt. Kontrollo lidhjen dhe rifresko historikun para riprovës.",
      );
    }
  } catch (cause) {
    await rollbackPhotos(uploadedPaths, cause);
  }
}
