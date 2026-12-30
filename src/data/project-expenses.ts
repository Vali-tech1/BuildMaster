import {
  PHOTO_BUCKET,
  PHOTO_MAX_BYTES,
  PHOTO_URL_TTL_SECONDS,
  getPrivatePhotoLinks,
  type PrivatePhotoSource,
} from "@/data/private-photos";
import { supabase, supabaseConfigError } from "@/lib/supabase";
import type {
  ProjectExpense,
  ProjectExpenseCategory,
  ProjectExpenseStatus,
} from "@/data/supabaseProject.types";

export type ProjectExpenseWithNames = ProjectExpense & {
  creatorName: string;
  reviewerName: string | null;
  receipt: PrivatePhotoSource | null;
};

export type ProjectExpensePermissions = {
  canCreate: boolean;
  canReview: boolean;
  canViewAll: boolean;
};

function getSupabase() {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? "Supabase is not configured.");
  }
  return supabase;
}

export async function getProjectExpensePermissions(
  projectId: string,
): Promise<ProjectExpensePermissions> {
  const { data, error } = await getSupabase().rpc(
    "get_project_expense_permissions",
    { p_project_id: projectId },
  );
  if (error)
    throw new Error(`Lejet e shpenzimeve nuk u morën: ${error.message}`);
  return {
    canCreate: data[0]?.can_create ?? false,
    canReview: data[0]?.can_review ?? false,
    canViewAll: data[0]?.can_view_all ?? false,
  };
}

const PAGE_SIZE = 20;

export async function getProjectExpenses(projectId: string, offset = 0) {
  const client = getSupabase();
  const { data, error } = await client
    .from("project_expenses")
    .select("*")
    .eq("project_id", projectId)
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + PAGE_SIZE);

  if (error) {
    throw new Error(`Shpenzimet nuk u ngarkuan: ${error.message}`);
  }

  const page = data.slice(0, PAGE_SIZE);
  const userIds = [
    ...new Set(
      page.flatMap((expense) =>
        [expense.created_by, expense.reviewed_by].filter(
          (id): id is string => id !== null,
        ),
      ),
    ),
  ];
  const [profiles, links] = await Promise.all([
    userIds.length
      ? client.rpc("project_contributors", {
          p_project: projectId,
          p_users: userIds,
        })
      : { data: [], error: null },
    getPrivatePhotoLinks(page.flatMap((expense) => expense.receipt_path ?? [])),
  ]);
  if (profiles.error)
    throw new Error(`Emrat e ekipit nuk u ngarkuan: ${profiles.error.message}`);
  const names = new Map(profiles.data.map((p) => [p.user_id, p.display_name]));
  const expenses: ProjectExpenseWithNames[] = page.map((expense) => ({
    ...expense,
    creatorName: names.get(expense.created_by) ?? "Anëtar i ekipit",
    reviewerName: expense.reviewed_by
      ? (names.get(expense.reviewed_by) ?? "Anëtar i ekipit")
      : null,
    receipt: expense.receipt_path
      ? {
          path: expense.receipt_path,
          url: links.get(expense.receipt_path) ?? null,
        }
      : null,
  }));
  return {
    expenses,
    nextOffset: data.length > PAGE_SIZE ? offset + PAGE_SIZE : null,
  };
}

export async function createProjectExpense(input: {
  projectId: string;
  date: string;
  amount: number;
  category: ProjectExpenseCategory;
  payee: string;
  description: string;
  isUnplanned: boolean;
  receiptBase64: string | null;
}): Promise<string> {
  const client = getSupabase();
  let uploadedPath: string | null = null;
  try {
    if (input.receiptBase64) {
      const byteLength =
        Math.floor((input.receiptBase64.length * 3) / 4) -
        (input.receiptBase64.endsWith("==")
          ? 2
          : input.receiptBase64.endsWith("=")
            ? 1
            : 0);
      if (byteLength > PHOTO_MAX_BYTES)
        throw new Error(
          "Fotografia e faturës duhet të jetë më e vogël se 8 MB.",
        );
      const binary = atob(input.receiptBase64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1)
        bytes[index] = binary.charCodeAt(index);
      const { data: userData, error: userError } = await client.auth.getUser();
      if (userError || !userData.user)
        throw new Error("Hyr përsëri për të bashkëngjitur faturën.");
      uploadedPath = `${userData.user.id}/${input.projectId}/expenses/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
      const { error: uploadError } = await client.storage
        .from(PHOTO_BUCKET)
        .upload(uploadedPath, bytes.buffer, {
          contentType: "image/jpeg",
          cacheControl: String(PHOTO_URL_TTL_SECONDS),
          upsert: false,
        });
      if (uploadError)
        throw new Error(`Fatura nuk u ngarkua: ${uploadError.message}`);
    }

    const { data, error } = await client.rpc("create_project_expense", {
      p_project_id: input.projectId,
      p_expense_date: input.date,
      p_amount: input.amount,
      p_category: input.category,
      p_payee: input.payee,
      p_description: input.description,
      p_is_unplanned: input.isUnplanned,
      p_receipt_path: uploadedPath,
    });
    if (error) throw new Error(`Shpenzimi nuk u ruajt: ${error.message}`);
    return data;
  } catch (cause) {
    if (uploadedPath) {
      const { error: cleanupError } = await client.storage
        .from(PHOTO_BUCKET)
        .remove([uploadedPath]);
      if (cleanupError) {
        const message =
          cause instanceof Error ? cause.message : "Shpenzimi nuk u ruajt.";
        throw new Error(
          `${message} Fatura e ngarkuar nuk u pastrua: ${cleanupError.message}`,
        );
      }
    }
    throw cause instanceof Error ? cause : new Error("Shpenzimi nuk u ruajt.");
  }
}

export async function reviewProjectExpense(
  expenseId: string,
  status: Extract<ProjectExpenseStatus, "approved" | "rejected">,
  note: string,
): Promise<void> {
  const { error } = await getSupabase().rpc("review_project_expense", {
    p_expense_id: expenseId,
    p_status: status,
    p_note: note.trim() || null,
  });
  if (error) throw new Error(`Vendimi nuk u ruajt: ${error.message}`);
}
