import { ConstructionProjectCard } from "@/components/ConstructionProjectCard";
import { FormScrollView } from "@/components/FormScrollView";
import { ButoniDil } from "@/components/ButoniDil";
import { Portfolio } from "@/components/Portfolio";
import { rememberSites, supportsDrafts } from "@/data/offline";
import { useSesioni } from "@/auth/sesioni";
import {
  countProjectsByStatus,
  projectStatuses,
  statusLabels,
} from "@/utils/construction-project";
import { createProject, getProjects } from "@/data/projects";
import { getMyOrganizations } from "@/data/organizations";
import type { ProjectSection } from "@/data/constructionProject.types";
import type {
  ProjectStatus,
  SupabaseProject,
} from "@/data/supabaseProject.types";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type ProjectForm = {
  name: string;
  location: string;
  description: string;
  status: ProjectStatus;
  progress: string;
  requireLocation: boolean;
  budget: string;
};

const initialForm: ProjectForm = {
  name: "",
  location: "",
  description: "",
  status: "Planned",
  progress: "0",
  requireLocation: false,
  budget: "0",
};

export default function Index() {
  const router = useRouter();
  const isDark = useColorScheme() === "dark";
  const { width, fontScale } = useWindowDimensions();
  const compactOverview = (Math.min(width, 800) - 56) / fontScale < 300;
  const user = useSesioni().session?.user.id;
  const [allProjects, setProjects] = useState<SupabaseProject[]>([]);
  const [archive, setArchive] = useState(false);
  const [cacheError, setCacheError] = useState(false);
  const projects = useMemo(
    () => allProjects.filter((p) => Boolean(p.archived_at) === archive),
    [allProjects, archive],
  );
  const statusCounts = useMemo(
    () => countProjectsByStatus(projects),
    [projects],
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formVisible, setFormVisible] = useState(false);
  const [form, setForm] = useState<ProjectForm>(initialForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [canManageProjects, setCanManageProjects] = useState(false);
  const [activeOrganizationId, setActiveOrganizationId] = useState<
    string | null
  >(null);

  const [company, setCompany] = useState("");
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const filteredProjects = useMemo(() => {
    if (!query || projects.length < 2) return projects;
    return projects.filter((p) =>
      (p.name + " " + (p.location ?? "")).toLowerCase().includes(query),
    );
  }, [projects, query]);
  const request = useRef(0);
  const loadProjects = useCallback(async () => {
    const id = ++request.current;
    setRefreshing(true);
    setError(null);
    try {
      const companies = await getMyOrganizations();
      if (id !== request.current) return;
      const active = companies.find((o) => o.is_default) ?? companies[0];
      if (!active) {
        if (user && supportsDrafts)
          void rememberSites(user, []).catch(() => setCacheError(true));
        setProjects([]);
        setActiveOrganizationId(null);
        setCompany("");
        setCanManageProjects(false);
        router.replace("/kompania");
        return;
      }
      const list = await getProjects(active.organization_id);
      if (id !== request.current) return;
      setCompany(active.organization_name);
      if (list.length < 2) setSearch("");
      setActiveOrganizationId(active.organization_id);
      setCanManageProjects(active.organization_role === "owner_admin");
      setProjects(list);
      if (user && supportsDrafts)
        void rememberSites(user, list).then(
          () => setCacheError(false),
          () => setCacheError(true),
        );
    } catch (cause) {
      if (id === request.current) {
        setProjects([]);
        setActiveOrganizationId(null);
        setCompany("");
        setCanManageProjects(false);
        setError(
          cause instanceof Error ? cause.message : "Projektet nuk u ngarkuan.",
        );
      }
    } finally {
      if (id === request.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [router, user]);
  useFocusEffect(
    useCallback(() => {
      setSearch("");
      void loadProjects();
      return () => {
        request.current++;
      };
    }, [loadProjects]),
  );
  function navigateToProjectSection(
    section: ProjectSection,
    projectId: string,
  ) {
    router.push({
      pathname: "./projects/[section]",
      params: { section, id: projectId },
    });
  }

  async function handleCreateProject() {
    const name = form.name.trim();
    const progress = Number(form.progress);
    const budget = Number(form.budget.replace(",", "."));
    if (!activeOrganizationId || saving) return;
    if (
      name.length > 160 ||
      form.location.length > 240 ||
      form.description.length > 3000
    ) {
      setFormError(
        "Maksimumi 160 karaktere për emrin, 240 për adresën dhe 3000 për përshkrimin.",
      );
      return;
    }

    if (!name) {
      setFormError("Emri i projektit është i detyrueshëm.");
      return;
    }

    if (
      !/^\d{1,3}$/.test(form.progress.trim()) ||
      !/^\d+([.,]\d{1,2})?$/.test(form.budget.trim()) ||
      budget >= 1e10 ||
      !Number.isInteger(progress) ||
      progress < 0 ||
      progress > 100 ||
      !Number.isFinite(budget) ||
      budget < 0
    ) {
      setFormError(
        "Progresi duhet të jetë 0–100 dhe buxheti pozitiv ose zero, me deri në dy shifra pas presjes.",
      );
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      await createProject({
        organizationId: activeOrganizationId,
        requireLocation: form.requireLocation,
        name,
        location: form.location.trim() || null,
        description: form.description.trim() || null,
        status: form.status,
        progress,
        budget,
      });
      setSearch("");
      void loadProjects();
      setForm(initialForm);
      setFormVisible(false);
    } catch (cause) {
      setFormError(
        cause instanceof Error
          ? cause.message
          : "Projekti nuk u ruajt në Supabase.",
      );
    } finally {
      setSaving(false);
    }
  }

  function renderEmptyState() {
    if (loading) {
      return (
        <View style={styles.state}>
          <ActivityIndicator color={isDark ? "#94b6dc" : "#355d86"} />
          <Text style={[styles.stateText, isDark && styles.mutedDark]}>
            Po ngarkohen projektet...
          </Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.state}>
          <Text style={[styles.errorText, isDark && styles.errorTextDark]}>
            {error}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void loadProjects()}
            style={styles.retryButton}
          >
            <Text style={styles.retryButtonText}>Provo përsëri</Text>
          </Pressable>
        </View>
      );
    }

    return (
      <Text style={[styles.stateText, isDark && styles.mutedDark]}>
        {search && projects.length > 1
          ? "Nuk u gjet projekt me këtë emër ose adresë."
          : archive
            ? "Nuk ka projekte të arkivuara."
            : canManageProjects
              ? "Krijo projektin e parë dhe më pas cakto punonjësit te Ekipi."
              : "Nuk të është caktuar ende një projekt. Kontakto administratorin."}
      </Text>
    );
  }

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={[
        styles.safeArea,
        { backgroundColor: isDark ? "#0e151d" : "#f5f7fa" },
      ]}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <FlatList
        renderScrollComponent={(props) => (
          <FormScrollView {...props} bottomOffset={32} />
        )}
        contentContainerStyle={[
          styles.container,
          { backgroundColor: isDark ? "#0e151d" : "#f5f7fa" },
        ]}
        data={filteredProjects}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadProjects()}
            tintColor={isDark ? "#94b6dc" : "#355d86"}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.topBar}>
              <View style={styles.titleBlock}>
                <Text style={[styles.titulli, isDark && styles.textDark]}>
                  BuildMaster
                </Text>
                <Text style={[styles.pershkrimi, isDark && styles.mutedDark]}>
                  {company || "Projektet e ndërtimit"}
                </Text>
              </View>
              <View style={styles.headerActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("./kompania")}
                  style={styles.companyButton}
                >
                  <Text style={styles.companyButtonText}>Ekipi</Text>
                </Pressable>
                <ButoniDil />
              </View>
            </View>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
                marginTop: 12,
              }}
            >
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("./llogaria")}
                style={styles.companyButton}
              >
                <Text style={styles.companyButtonText}>Llogaria</Text>
              </Pressable>
              {supportsDrafts && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("./draftet")}
                  style={styles.companyButton}
                >
                  <Text style={styles.companyButtonText}>Pa internet</Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSearch("");
                  setArchive(!archive);
                }}
                style={styles.companyButton}
              >
                <Text style={styles.companyButtonText}>
                  {archive ? "Kthehu te projektet" : "Arkivi"}
                </Text>
              </Pressable>
            </View>
            {cacheError && (
              <Text style={[styles.errorText, isDark && styles.errorTextDark]}>
                Lista për punë pa internet nuk u ruajt. Rifresko për ta
                riprovuar.
              </Text>
            )}
            {!!projects.length && (
              <View style={styles.overview}>
                {projectStatuses.map((status) => (
                  <View
                    key={status}
                    accessible
                    accessibilityLabel={`${statusLabels[status]}, ${statusCounts[status]}`}
                    style={[
                      styles.overviewItem,
                      compactOverview && styles.overviewItemWide,
                    ]}
                  >
                    <Text
                      style={[
                        styles.overviewCount,
                        status === "Delayed" && styles.delayedCount,
                      ]}
                    >
                      {statusCounts[status]}
                    </Text>
                    <Text style={styles.overviewCaption}>
                      {statusLabels[status]}
                    </Text>
                  </View>
                ))}
              </View>
            )}
            <Portfolio projects={projects} />
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, isDark && styles.textDark]}>
                {archive ? "Arkivi" : "Projektet"} · {projects.length}
              </Text>
              {canManageProjects && !archive && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setFormError(null);
                    setFormVisible(true);
                  }}
                  style={({ pressed }) => [
                    styles.addButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.addButtonText}>+ Shto projekt</Text>
                </Pressable>
              )}
            </View>
            {projects.length > 1 && (
              <TextInput
                placeholder="Kërko projekt ose adresë"
                placeholderTextColor="#8595a8"
                accessibilityLabel="Kërko projekt ose adresë"
                value={search}
                onChangeText={setSearch}
                style={{
                  color: isDark ? "#fff" : "#1e293b",
                  backgroundColor: isDark ? "#17212b" : "white",
                  paddingHorizontal: 16,
                  minHeight: 46,
                  borderRadius: 12,
                  marginTop: 12,
                }}
              />
            )}
            {error && projects.length > 0 && (
              <Text style={[styles.errorText, isDark && styles.errorTextDark]}>
                {error}
              </Text>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.projectItem}>
            <ConstructionProjectCard
              onNavigate={navigateToProjectSection}
              project={item}
            />
          </View>
        )}
        ListEmptyComponent={renderEmptyState}
        ListFooterComponent={
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push("./privatesia")}
            style={{ padding: 18 }}
          >
            <Text style={[styles.stateText, isDark && styles.mutedDark]}>
              Privatësia e të dhënave
            </Text>
          </Pressable>
        }
      />
      <Modal
        animationType="slide"
        onRequestClose={() => {
          if (!saving) setFormVisible(false);
        }}
        transparent
        visible={formVisible}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.formSheet, isDark && styles.formSheetDark]}>
            <FormScrollView contentContainerStyle={styles.formContent}>
              <Text style={[styles.formTitle, isDark && styles.textDark]}>
                Shto projekt të ri
              </Text>
              <Text style={[styles.formNotice, isDark && styles.mutedDark]}>
                Kompania aktive · {company}. Regjistro shpenzimet veçmas që të
                mbeten të lidhura me përfituesin dhe arsyen.
              </Text>
              <FormField
                label="Emri i projektit *"
                value={form.name}
                onChangeText={(name) =>
                  setForm((current) => ({ ...current, name }))
                }
                isDark={isDark}
              />
              <FormField
                label="Lokacioni"
                value={form.location}
                onChangeText={(location) =>
                  setForm((current) => ({ ...current, location }))
                }
                isDark={isDark}
              />
              <FormField
                label="Përshkrimi"
                value={form.description}
                onChangeText={(description) =>
                  setForm((current) => ({ ...current, description }))
                }
                isDark={isDark}
                multiline
              />
              <Text style={[styles.fieldLabel, isDark && styles.mutedDark]}>
                Statusi
              </Text>
              <View style={styles.statusOptions}>
                {projectStatuses.map((status) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: form.status === status }}
                    key={status}
                    onPress={() =>
                      setForm((current) => ({ ...current, status }))
                    }
                    style={[
                      styles.statusOption,
                      isDark && styles.statusOptionDark,
                      form.status === status && styles.statusOptionSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusOptionText,
                        isDark && styles.mutedDark,
                        form.status === status &&
                          styles.statusOptionTextSelected,
                      ]}
                    >
                      {statusLabels[status]}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <FormField
                label="Progresi (%)"
                value={form.progress}
                onChangeText={(progress) =>
                  setForm((current) => ({ ...current, progress }))
                }
                isDark={isDark}
                keyboardType="number-pad"
              />
              <FormField
                label="Buxheti (€)"
                value={form.budget}
                onChangeText={(budget) =>
                  setForm((current) => ({ ...current, budget }))
                }
                isDark={isDark}
                keyboardType="decimal-pad"
              />
              <View style={[styles.sectionHeader, { gap: 8 }]}>
                <Text
                  style={[
                    styles.fieldLabel,
                    { flex: 1 },
                    isDark && styles.textDark,
                  ]}
                >
                  Kërko vendndodhjen me çdo raport ditor
                </Text>
                <Switch
                  accessibilityLabel="Kërko vendndodhjen"
                  value={form.requireLocation}
                  onValueChange={(requireLocation) =>
                    setForm((f) => ({ ...f, requireLocation }))
                  }
                />
              </View>
              {formError && (
                <Text
                  style={[styles.formError, isDark && styles.errorTextDark]}
                >
                  {formError}
                </Text>
              )}
              <View style={styles.formActions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => setFormVisible(false)}
                  style={[
                    styles.cancelButton,
                    isDark && styles.cancelButtonDark,
                  ]}
                >
                  <Text
                    style={[styles.cancelButtonText, isDark && styles.textDark]}
                  >
                    Anulo
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => void handleCreateProject()}
                  style={[styles.saveButton, saving && styles.disabledButton]}
                >
                  {saving ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.saveButtonText}>Ruaj në Supabase</Text>
                  )}
                </Pressable>
              </View>
            </FormScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function FormField({
  label,
  value,
  onChangeText,
  isDark,
  multiline = false,
  keyboardType = "default",
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  isDark: boolean;
  multiline?: boolean;
  keyboardType?: "default" | "number-pad" | "decimal-pad";
}) {
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, isDark && styles.mutedDark]}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        keyboardType={keyboardType}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={label}
        placeholderTextColor={isDark ? "#8291a0" : "#8996a3"}
        style={[
          styles.input,
          isDark && styles.inputDark,
          multiline && styles.multilineInput,
        ]}
        value={value}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 32,
    alignSelf: "center",
    width: "100%",
    maxWidth: 800,
  },
  header: {
    width: "100%",
  },
  overview: {
    backgroundColor: "#142a41",
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 14,
    marginVertical: 14,
  },
  overviewItem: { width: "25%", alignItems: "center" },
  overviewItemWide: { width: "50%" },
  overviewCount: { color: "#ffffff", fontSize: 22, fontWeight: "700" },
  delayedCount: { color: "#ffc681" },
  overviewCaption: {
    color: "#d8e5f2",
    fontSize: 12,
    marginTop: 4,
    textAlign: "center",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  headerActions: {
    alignItems: "flex-end",
    gap: 8,
  },
  companyButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "#355d86",
  },
  companyButtonText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  titleBlock: { flex: 1 },
  titulli: {
    color: "#1e293b",
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  pershkrimi: {
    marginTop: 4,
    marginBottom: 20,
    color: "#64748b",
    fontSize: 14,
  },
  sectionTitle: {
    marginTop: 8,
    marginBottom: 12,
    color: "#26384a",
    fontSize: 18,
    fontWeight: "700",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  addButton: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "#355d86",
  },
  addButtonText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  pressed: { opacity: 0.75 },
  projectItem: { marginBottom: 16 },
  state: {
    alignItems: "center",
    paddingVertical: 28,
  },
  stateText: {
    paddingVertical: 16,
    color: "#64748b",
    textAlign: "center",
  },
  errorText: {
    color: "#a33b32",
    fontSize: 14,
    textAlign: "center",
  },
  errorTextDark: { color: "#ff9d91" },
  retryButton: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#355d86",
  },
  retryButtonText: { color: "#ffffff", fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(4, 10, 18, 0.58)",
  },
  formSheet: {
    maxHeight: "92%",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: "#ffffff",
  },
  formSheetDark: { backgroundColor: "#17212b" },
  formContent: { padding: 20, paddingBottom: 36 },
  formTitle: {
    color: "#182433",
    fontSize: 21,
    fontWeight: "700",
  },
  formNotice: {
    marginTop: 8,
    marginBottom: 14,
    color: "#68788a",
    fontSize: 12,
    lineHeight: 18,
  },
  field: { marginTop: 10 },
  fieldLabel: {
    marginBottom: 6,
    color: "#68788a",
    fontSize: 13,
    fontWeight: "600",
  },
  input: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#d9e1e8",
    borderRadius: 10,
    color: "#182433",
    backgroundColor: "#ffffff",
    fontSize: 15,
  },
  inputDark: {
    borderColor: "#334250",
    color: "#f1f5f9",
    backgroundColor: "#202d39",
  },
  multilineInput: { minHeight: 78, textAlignVertical: "top" },
  statusOptions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  statusOption: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#d9e1e8",
    borderRadius: 18,
  },
  statusOptionDark: { borderColor: "#40515f" },
  statusOptionSelected: {
    borderColor: "#355d86",
    backgroundColor: "#355d86",
  },
  statusOptionText: { color: "#526171", fontSize: 12 },
  statusOptionTextSelected: { color: "#ffffff", fontWeight: "700" },
  formError: {
    marginTop: 14,
    color: "#a33b32",
    fontSize: 13,
    lineHeight: 19,
  },
  formActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 20,
  },
  cancelButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: "#edf1f5",
  },
  cancelButtonDark: { backgroundColor: "#263746" },
  cancelButtonText: { color: "#26384a", fontWeight: "600" },
  saveButton: {
    minHeight: 44,
    minWidth: 150,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: "#355d86",
  },
  disabledButton: { opacity: 0.65 },
  saveButtonText: { color: "#ffffff", fontWeight: "700" },
  textDark: { color: "#f1f5f9" },
  mutedDark: { color: "#a4b1bf" },
});
