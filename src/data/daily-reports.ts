import { supabase, supabaseConfigError } from "@/lib/supabase";
import type { DailyReport } from "@/data/supabaseProject.types";
import type { PdfReport } from "@/utils/report-pdf";
import {
  PHOTO_BUCKET,
  PHOTO_MAX_BYTES,
  PHOTO_URL_TTL_SECONDS,
  getPrivatePhotoLinks,
  type PrivatePhotoSource,
} from "@/data/private-photos";

export async function getExportRows(
  projectId: string,
  start: string,
  end: string,
) {
  const client = getSupabase();
  const rows: PdfReport[] = [];
  const size = 100;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await client
      .from("daily_reports")
      .select(
        "report_date,author_id,work_description,progress_percent,issues,photo_paths",
      )
      .eq("project_id", projectId)
      .gte("report_date", start)
      .lte("report_date", end)
      .order("report_date")
      .order("created_at")
      .order("id")
      .range(offset, offset + size - 1);
    if (error) throw new Error("Raportet nuk u ngarkuan për PDF.");
    if (!data.length) break;
    const profiles = await client.rpc("project_contributors", {
      p_project: projectId,
      p_users: [...new Set(data.map((r) => r.author_id))],
    });
    if (profiles.error) throw new Error("Autorët nuk u ngarkuan.");
    const names = new Map(
      profiles.data.map((p) => [p.user_id, p.display_name]),
    );
    for (const { author_id, photo_paths, ...row } of data) {
      rows.push({
        ...row,
        author: names.get(author_id) ?? "Anëtar i ekipit",
        photos: photo_paths.length,
      });
    }
    if (data.length < size) break;
  }
  return rows;
}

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
  photos: PrivatePhotoSource[];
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

  if (!data.length) return { reports: [], hasMore: false };
  const hasMore = data.length > pageSize;
  const page = data.slice(0, pageSize);
  const authorIds = [...new Set(page.map((report) => report.author_id))];
  const [locations, profiles, links] = await Promise.all([
    client
      .from("report_locations")
      .select("report_id,latitude,longitude,accuracy_m")
      .in(
        "report_id",
        page.map((r) => r.id),
      ),
    client.rpc("project_contributors", {
      p_project: projectId,
      p_users: authorIds,
    }),
    getPrivatePhotoLinks(page.flatMap((r) => r.photo_paths)),
  ]);
  if (locations.error)
    throw new Error("Vendndodhjet nuk u ngarkuan. Provo përsëri.");
  if (profiles.error)
    throw new Error(`Autorët nuk u ngarkuan: ${profiles.error.message}`);
  const pins = new Map(locations.data.map((pin) => [pin.report_id, pin]));
  const authorNames = new Map(
    profiles.data.map((p) => [p.user_id, p.display_name]),
  );
  const reports = page.map((report) => ({
    ...report,
    pin: pins.get(report.id) ?? null,
    photos: report.photo_paths.map((path) => ({
      path,
      url: links.get(path) ?? null,
    })),
    authorName: authorNames.get(report.author_id) ?? "Anëtar i ekipit",
  }));
  return { reports, hasMore };
}

export async function createDailyReport(input: {
  draftId?: string;
  projectId: string;
  reportDate: string;
  workDescription: string;
  progressPercent: number | null;
  pin: ReportPin | null;
  issues: string | null;
  photos: DailyReportPhotoUpload[];
}): Promise<"saved" | "already-saved"> {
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

    const args = {
      p_project_id: input.projectId,
      p_report_date: input.reportDate,
      p_work_description: input.workDescription,
      p_progress_percent: input.progressPercent,
      p_lat: input.pin?.latitude ?? null,
      p_lng: input.pin?.longitude ?? null,
      p_accuracy: input.pin?.accuracy_m ?? null,
      p_issues: input.issues,
      p_photo_paths: uploadedPaths,
    };
    const { error, data } = input.draftId
      ? await client.rpc("submit_report_draft", {
          ...args,
          p_draft: input.draftId,
        })
      : await client.rpc("create_daily_report", args);
    if (error) {
      if (input.draftId && error.code === "PGRST202")
        throw new Error(
          "Dërgimi i drafteve kërkon përditësimin e Supabase. Kopja lokale është ruajtur.",
        );
      throw new Error(
        error.message.startsWith("Location")
          ? "Rregulli i vendndodhjes ndryshoi. Hape projektin përsëri."
          : "Raporti nuk u ruajt. Kontrollo lidhjen dhe rifresko historikun para riprovës.",
      );
    }
    if (data === false) {
      await removeUploadedPhotos(uploadedPaths);
      return "already-saved";
    }
    return "saved";
  } catch (cause) {
    return rollbackPhotos(uploadedPaths, cause);
  }
}
