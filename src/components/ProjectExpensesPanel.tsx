import {
  createProjectExpense,
  getProjectExpenses,
  getProjectExpensePermissions,
  reviewProjectExpense,
} from "@/data/project-expenses";
import type {
  ProjectExpenseCategory,
  ProjectExpenseStatus,
} from "@/data/supabaseProject.types";
import { formatProjectDate } from "@/utils/construction-project";
import { pickSitePhotos, type SitePhoto } from "@/utils/site-photos";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";

const categories: { value: ProjectExpenseCategory; label: string }[] = [
  { value: "materials", label: "Materiale" },
  { value: "labor", label: "Punë" },
  { value: "transport", label: "Transport" },
  { value: "equipment", label: "Pajisje" },
  { value: "other", label: "Tjetër" },
];

const money = new Intl.NumberFormat("sq-AL", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
});

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function statusLabel(status: ProjectExpenseStatus) {
  if (status === "approved") return "Miratuar";
  if (status === "rejected") return "Refuzuar";
  return "Në pritje";
}

export function ProjectExpensesPanel({
  projectId,
  onLedgerChanged,
}: {
  projectId: string;
  onLedgerChanged?: () => Promise<void>;
}) {
  const isDark = useColorScheme() === "dark";
  const styles = useMemo(() => makeStyles(isDark), [isDark]);
  const [expenses, setExpenses] = useState<
    Awaited<ReturnType<typeof getProjectExpenses>>
  >([]);
  const [permissions, setPermissions] = useState({
    canCreate: false,
    canReview: false,
    canViewAll: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<ProjectExpenseCategory>("materials");
  const [payee, setPayee] = useState("");
  const [description, setDescription] = useState("");
  const [receipt, setReceipt] = useState<SitePhoto | null>(null);
  const [unplanned, setUnplanned] = useState(false);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    setError(null);
    try {
      const access = await getProjectExpensePermissions(projectId);
      setPermissions(access);
      setExpenses(await getProjectExpenses(projectId));
      await onLedgerChanged?.();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Shpenzimet nuk u ngarkuan.",
      );
    } finally {
      setLoading(false);
    }
  }, [projectId, onLedgerChanged]);

  useEffect(() => {
    let active = true;
    getProjectExpensePermissions(projectId)
      .then(async (access) => {
        if (!active) return;
        setPermissions(access);
        const rows = await getProjectExpenses(projectId);
        if (active) setExpenses(rows);
      })
      .catch((cause: unknown) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Shpenzimet nuk u ngarkuan.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  function resetForm() {
    setDate(today());
    setAmount("");
    setCategory("materials");
    setPayee("");
    setDescription("");
    setReceipt(null);
    setUnplanned(false);
  }

  async function chooseReceipt(camera = false) {
    setError(null);
    setSaving(true);
    try {
      const [photo] = await pickSitePhotos(camera, 1);
      if (photo) setReceipt(photo);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fatura nuk u lexua.");
    } finally {
      setSaving(false);
    }
  }
  async function submit() {
    const value = Number(amount.replace(",", "."));
    if (!validDate(date)) {
      setError("Shkruaj datën në formatin YYYY-MM-DD.");
      return;
    }
    if (
      !/^\d+([.,]\d{1,2})?$/.test(amount.trim()) ||
      !Number.isFinite(value) ||
      value <= 0 ||
      value >= 10_000_000_000
    ) {
      setError(
        "Shkruaj një shumë të vlefshme me maksimumi dy shifra pas presjes.",
      );
      return;
    }
    if (!payee.trim() || !description.trim()) {
      setError("Plotëso përfituesin dhe arsyen e shpenzimit.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createProjectExpense({
        projectId,
        date,
        amount: value,
        category,
        payee: payee.trim(),
        description: description.trim(),
        isUnplanned: unplanned,
        receiptBase64: receipt?.base64 ?? null,
      });
      setModalOpen(false);
      resetForm();
      setMessage("Shpenzimi u regjistrua dhe pret shqyrtim.");
      await reload();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Shpenzimi nuk u ruajt.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function review(id: string, status: "approved" | "rejected") {
    if (status === "rejected" && !(reviewNotes[id] ?? "").trim()) {
      setError("Shkruaj arsyen para se ta refuzosh shpenzimin.");
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await reviewProjectExpense(id, status, reviewNotes[id] ?? "");
      setMessage(
        status === "approved" ? "Shpenzimi u miratua." : "Shpenzimi u refuzua.",
      );
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Vendimi nuk u ruajt.");
    } finally {
      setSaving(false);
    }
  }

  const totals = expenses.reduce(
    (a, e) => {
      if (e.status === "submitted") a.pending += e.amount;
      if (e.status === "approved") a.approved += e.amount;
      if (e.is_unplanned && e.status !== "rejected") a.unplanned += e.amount;
      return a;
    },
    { pending: 0, approved: 0, unplanned: 0 },
  );
  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <View style={styles.copy}>
          <Text style={styles.title}>Regjistri i shpenzimeve</Text>
          <Text style={styles.muted}>
            Shëno përfituesin, arsyen dhe nëse shpenzimi ishte i paplanifikuar.
          </Text>
        </View>
        {permissions.canCreate && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setError(null);
              setModalOpen(true);
            }}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>+ Shto</Text>
          </Pressable>
        )}
      </View>
      {!loading && (
        <Pressable
          accessibilityRole="button"
          style={styles.receiptButton}
          disabled={saving}
          onPress={() => void reload()}
        >
          <Text style={styles.receiptButtonText}>Rifresko regjistrin</Text>
        </Pressable>
      )}
      {expenses.length > 0 && (
        <View style={styles.expense}>
          <Text style={styles.strong}>
            {permissions.canViewAll ? "Zërat e regjistrit" : "Zërat e mi"}
          </Text>
          <Text style={styles.detail}>
            Miratuar · {money.format(totals.approved)}
          </Text>
          <Text style={styles.detail}>
            Në pritje · {money.format(totals.pending)}
          </Text>
          <Text style={styles.unplanned}>
            Prej tyre të paplanifikuara · {money.format(totals.unplanned)}
          </Text>
        </View>
      )}
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      {message && <Text style={styles.message}>{message}</Text>}
      {loading ? (
        <ActivityIndicator color={styles.accent} style={styles.loader} />
      ) : !permissions.canViewAll && !permissions.canCreate ? (
        <Text style={styles.empty}>
          Nuk ke leje për të parë ose regjistruar shpenzime në këtë projekt.
        </Text>
      ) : expenses.length === 0 ? (
        <Text style={styles.empty}>Nuk ka shpenzime të regjistruara.</Text>
      ) : (
        expenses.map((expense) => (
          <View key={expense.id} style={styles.expense}>
            <View style={styles.row}>
              <Text style={styles.amount}>{money.format(expense.amount)}</Text>
              <Text
                style={[
                  styles.badge,
                  expense.status === "approved" && styles.approved,
                  expense.status === "rejected" && styles.rejected,
                ]}
              >
                {statusLabel(expense.status)}
              </Text>
            </View>
            <Text style={styles.detail}>
              {formatProjectDate(expense.expense_date)} ·{" "}
              {
                categories.find((item) => item.value === expense.category)
                  ?.label
              }
            </Text>
            <Text style={styles.detail}>
              Përfituesi: <Text style={styles.strong}>{expense.payee}</Text>
            </Text>
            <Text style={styles.body}>{expense.description}</Text>
            <Text style={styles.detail}>Regjistroi: {expense.creatorName}</Text>
            {expense.is_unplanned && (
              <Text style={styles.unplanned}>Shpenzim i paplanifikuar</Text>
            )}
            {expense.receipt_path && !expense.receiptUrl && (
              <Text style={styles.error}>Fotoja e faturës nuk u hap.</Text>
            )}
            {expense.receiptUrl && (
              <Image
                accessibilityLabel="Foto e faturës"
                source={{ uri: expense.receiptUrl }}
                style={styles.receiptPreview}
              />
            )}
            {expense.review_note && (
              <Text style={styles.detail}>
                Shënim shqyrtimi: {expense.review_note}
              </Text>
            )}
            {expense.reviewerName && (
              <Text style={styles.detail}>
                Shqyrtoi: {expense.reviewerName}
              </Text>
            )}
            {permissions.canReview && expense.status === "submitted" && (
              <>
                <TextInput
                  accessibilityLabel="Shënim për miratimin ose refuzimin"
                  onChangeText={(value) =>
                    setReviewNotes((current) => ({
                      ...current,
                      [expense.id]: value,
                    }))
                  }
                  maxLength={1000}
                  placeholder="Shënim për vendimin"
                  placeholderTextColor={styles.muted.color}
                  style={styles.input}
                  value={reviewNotes[expense.id] ?? ""}
                />
                <View style={styles.actions}>
                  <Pressable
                    disabled={saving}
                    onPress={() => void review(expense.id, "rejected")}
                    style={[styles.reviewButton, styles.rejectButton]}
                  >
                    <Text style={styles.rejectText}>Refuzo</Text>
                  </Pressable>
                  <Pressable
                    disabled={saving}
                    onPress={() => void review(expense.id, "approved")}
                    style={[styles.reviewButton, styles.approveButton]}
                  >
                    <Text style={styles.approveText}>Mirato</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        ))
      )}
      <Modal
        animationType="slide"
        onRequestClose={() => {
          if (!saving) setModalOpen(false);
        }}
        transparent
        visible={modalOpen}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <ScrollView
              contentContainerStyle={styles.form}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.title}>Regjistro shpenzim</Text>
              <Field
                label="Data (YYYY-MM-DD)"
                value={date}
                onChangeText={setDate}
                styles={styles}
              />
              <Field
                label="Shuma (€)"
                value={amount}
                onChangeText={setAmount}
                styles={styles}
                keyboardType="decimal-pad"
              />
              <Text style={styles.label}>Kategoria</Text>
              <View style={styles.categories}>
                {categories.map((item) => (
                  <Pressable
                    key={item.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: category === item.value }}
                    onPress={() => setCategory(item.value)}
                    style={[
                      styles.category,
                      category === item.value && styles.categorySelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryText,
                        category === item.value && styles.categoryTextSelected,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Field
                label="Përfituesi / furnizuesi"
                value={payee}
                onChangeText={setPayee}
                styles={styles}
                maxLength={200}
              />
              <Field
                label="Arsyeja e shpenzimit"
                value={description}
                onChangeText={setDescription}
                styles={styles}
                maxLength={2000}
                multiline
              />
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => void chooseReceipt()}
                style={styles.receiptButton}
              >
                <Text style={styles.receiptButtonText}>
                  {receipt
                    ? "Ndrysho foton e faturës"
                    : "Bashkëngjit foto të faturës"}
                </Text>
              </Pressable>
              <Pressable
                disabled={saving}
                accessibilityRole="button"
                onPress={() => void chooseReceipt(true)}
                style={styles.receiptButton}
              >
                <Text style={styles.receiptButtonText}>Fotografo faturën</Text>
              </Pressable>
              {receipt && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setReceipt(null)}
                >
                  <Text style={styles.error}>Hiq faturën</Text>
                </Pressable>
              )}
              {receipt && (
                <Image
                  accessibilityLabel="Pamja paraprake e faturës"
                  source={{ uri: receipt.uri }}
                  style={styles.receiptPreview}
                />
              )}
              <Text style={styles.muted}>
                Deri në 8 MB. Fatura ruhet në hapësirë private.
              </Text>
              <View style={styles.switchRow}>
                <Text style={styles.body}>Shpenzim i paplanifikuar</Text>
                <Switch value={unplanned} onValueChange={setUnplanned} />
              </View>
              <Text style={styles.muted}>
                Shpenzimi regjistrohet si në pritje derisa të shqyrtohet.
              </Text>
              {error && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              )}
              <View style={styles.actions}>
                <Pressable
                  disabled={saving}
                  onPress={() => setModalOpen(false)}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.secondaryText}>Anulo</Text>
                </Pressable>
                <Pressable
                  disabled={saving}
                  onPress={() => void submit()}
                  style={styles.primaryButton}
                >
                  {saving ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.primaryButtonText}>
                      Ruaj shpenzimin
                    </Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  styles,
  keyboardType = "default",
  maxLength,
  multiline = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  styles: ReturnType<typeof makeStyles>;
  keyboardType?: "default" | "decimal-pad";
  maxLength?: number;
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        keyboardType={keyboardType}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={label}
        placeholderTextColor={styles.muted.color}
        style={[styles.input, multiline && styles.multiline]}
        value={value}
      />
    </View>
  );
}

function makeStyles(dark: boolean) {
  const color = {
    background: dark ? "#0e151d" : "#f5f7fa",
    surface: dark ? "#17212b" : "#fff",
    text: dark ? "#f1f5f9" : "#1e293b",
    muted: dark ? "#a4b1bf" : "#64748b",
    border: dark ? "#334250" : "#dbe3eb",
    accent: dark ? "#94b6dc" : "#355d86",
    error: dark ? "#ff9d91" : "#a33b32",
  };
  return {
    accent: color.accent,
    ...StyleSheet.create({
      panel: {
        marginTop: 16,
        padding: 16,
        borderRadius: 16,
        backgroundColor: color.surface,
        gap: 12,
      },
      header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
      copy: { flex: 1 },
      title: { color: color.text, fontSize: 18, fontWeight: "700" },
      muted: { color: color.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
      primaryButton: {
        minHeight: 42,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 14,
        borderRadius: 10,
        backgroundColor: color.accent,
      },
      primaryButtonText: { color: "#fff", fontWeight: "700", fontSize: 13 },
      loader: { marginVertical: 18 },
      empty: { color: color.muted, paddingVertical: 14 },
      error: { color: color.error, fontSize: 13 },
      message: { color: "#247248", fontSize: 13 },
      expense: {
        paddingTop: 12,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: color.border,
        gap: 6,
      },
      row: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
      },
      amount: { color: color.text, fontSize: 17, fontWeight: "700" },
      badge: {
        color: color.accent,
        backgroundColor: color.background,
        borderRadius: 20,
        paddingHorizontal: 9,
        paddingVertical: 5,
        fontSize: 11,
        overflow: "hidden",
      },
      approved: { color: "#247248" },
      rejected: { color: color.error },
      detail: { color: color.muted, fontSize: 12, lineHeight: 18 },
      strong: { color: color.text, fontWeight: "600" },
      body: { color: color.text, fontSize: 13, lineHeight: 19 },
      unplanned: { color: "#a64f18", fontSize: 12, fontWeight: "700" },
      receiptButton: {
        minHeight: 40,
        justifyContent: "center",
        paddingHorizontal: 12,
        borderWidth: 1,
        borderColor: color.border,
        borderRadius: 9,
        alignSelf: "flex-start",
      },
      receiptButtonText: {
        color: color.accent,
        fontSize: 12,
        fontWeight: "600",
      },
      receiptPreview: {
        width: 180,
        height: 128,
        borderRadius: 10,
        resizeMode: "cover",
        marginTop: 6,
      },
      input: {
        minHeight: 42,
        paddingHorizontal: 11,
        borderWidth: 1,
        borderColor: color.border,
        borderRadius: 9,
        color: color.text,
        backgroundColor: color.surface,
      },
      actions: {
        flexDirection: "row",
        justifyContent: "flex-end",
        gap: 9,
        marginTop: 5,
      },
      reviewButton: {
        minHeight: 38,
        justifyContent: "center",
        paddingHorizontal: 12,
        borderRadius: 9,
      },
      approveButton: { backgroundColor: color.accent },
      rejectButton: { borderWidth: 1, borderColor: color.border },
      approveText: { color: "#fff", fontWeight: "700" },
      rejectText: { color: color.error, fontWeight: "600" },
      field: { gap: 6, marginTop: 10 },
      label: { color: color.muted, fontSize: 12, fontWeight: "600" },
      multiline: {
        minHeight: 78,
        textAlignVertical: "top",
        paddingVertical: 10,
      },
      categories: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
      category: {
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: color.border,
      },
      categorySelected: {
        borderColor: color.accent,
        backgroundColor: color.accent,
      },
      categoryText: { color: color.muted, fontSize: 12 },
      categoryTextSelected: { color: "#fff", fontWeight: "700" },
      switchRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginTop: 12,
      },
      backdrop: {
        flex: 1,
        justifyContent: "flex-end",
        backgroundColor: "rgba(4,10,18,0.58)",
      },
      sheet: {
        maxHeight: "92%",
        borderTopLeftRadius: 22,
        borderTopRightRadius: 22,
        backgroundColor: color.surface,
      },
      form: { padding: 20, paddingBottom: 36 },
      secondaryButton: {
        minHeight: 42,
        justifyContent: "center",
        paddingHorizontal: 14,
        borderRadius: 10,
        backgroundColor: color.background,
      },
      secondaryText: { color: color.text, fontWeight: "600" },
    }),
  };
}
