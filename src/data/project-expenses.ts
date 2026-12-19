import { supabase, supabaseConfigError } from "@/lib/supabase";
import type {
  ProjectExpense,
  ProjectExpenseCategory,
  ProjectExpenseStatus,
} from "@/data/supabaseProject.types";

export type ProjectExpenseWithNames = ProjectExpense & {
  creatorName: string;
  reviewerName: string | null;
  receiptUrl: string | null;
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

export async function getProjectExpenses(
  projectId: string,
): Promise<ProjectExpenseWithNames[]> {
  const client = getSupabase();
  const { data, error } = await client
    .from("project_expenses")
    .select("*")
    .eq("project_id", projectId)
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Shpenzimet nuk u ngarkuan: ${error.message}`);
  }

  const userIds = [
    ...new Set(
      data.flatMap((expense) =>
        [expense.created_by, expense.reviewed_by].filter(
          (id): id is string => id !== null,
        ),
      ),
    ),
  ];
  const names = new Map<string, string>();

  if (userIds.length > 0) {
    const { data: profiles, error: profilesError } = await client.rpc(
      "project_contributors",
      { p_project: projectId, p_users: userIds },
    );
    if (profilesError) {
      throw new Error(
        `Emrat e ekipit nuk u ngarkuan: ${profilesError.message}`,
      );
    }
    for (const profile of profiles)
      names.set(profile.user_id, profile.display_name);
  }

  return Promise.all(
    data.map(async (expense) => {
      let receiptUrl: string | null = null;
      if (expense.receipt_path) {
        const { data: signed, error: signedError } = await client.storage
          .from("daily-report-photos")
          .createSignedUrl(expense.receipt_path, 60 * 60);
        if (!signedError) receiptUrl = signed.signedUrl;
      }
      return {
        ...expense,
        creatorName: names.get(expense.created_by) ?? "Anëtar i ekipit",
        reviewerName: expense.reviewed_by
          ? (names.get(expense.reviewed_by) ?? "Anëtar i ekipit")
          : null,
        receiptUrl,
      };
    }),
  );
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
      if (byteLength > 8 * 1024 * 1024)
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
        .from("daily-report-photos")
        .upload(uploadedPath, bytes.buffer, {
          contentType: "image/jpeg",
          cacheControl: "3600",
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
        .from("daily-report-photos")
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
