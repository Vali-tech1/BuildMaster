import {
  setArchived,
  setLocationRule,
  updateProjectDetails,
} from "@/data/projects";
import { FormScrollView } from "@/components/FormScrollView";
import type { SupabaseProject } from "@/data/supabaseProject.types";
import {
  calculateProjectProgress,
  projectStatuses,
  statusLabels,
} from "@/utils/construction-project";
import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";

export function ProjectDetailsPanel({
  project,
  canEdit,
  onUpdated,
}: {
  project: SupabaseProject;
  canEdit: boolean;
  onUpdated: (project: SupabaseProject) => void;
}) {
  const dark = useColorScheme() === "dark";
  const styles = makeStyles(dark);
  const [visible, setVisible] = useState(false);
  const [name, setName] = useState(project.name);
  const [location, setLocation] = useState(project.location ?? "");
  const [description, setDescription] = useState(project.description ?? "");
  const [status, setStatus] = useState(project.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function toggleArchive() {
    setSaving(true);
    setError(null);
    try {
      await setArchived(project.id, !project.archived_at);
      onUpdated({
        ...project,
        archived_at: project.archived_at ? null : new Date().toISOString(),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Arkivi nuk u ndryshua.");
    } finally {
      setSaving(false);
    }
  }

  async function changeRule(required: boolean) {
    setError(null);
    setSaving(true);
    try {
      await setLocationRule(project.id, required);
      onUpdated({ ...project, require_report_location: required });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Provo përsëri.");
    } finally {
      setSaving(false);
    }
  }
  function openEditor() {
    setName(project.name);
    setLocation(project.location ?? "");
    setDescription(project.description ?? "");
    setStatus(project.status);
    setError(null);
    setVisible(true);
  }

  async function save() {
    if (!name.trim()) {
      setError("Emri i projektit është i detyrueshëm.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await updateProjectDetails({
        id: project.id,
        name: name.trim(),
        location: location.trim() || null,
        description: description.trim() || null,
        status,
      });
      onUpdated(updated);
      setVisible(false);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Projekti nuk u përditësua.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.panel}>
      <View style={styles.heading}>
        <View style={styles.copy}>
          <Text style={styles.title}>{project.name}</Text>
          <Text style={styles.subtitle}>
            {project.location ?? "Lokacioni nuk është dhënë"}
          </Text>
        </View>
        {canEdit && !project.archived_at && (
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={openEditor}
            style={styles.editButton}
          >
            <Text style={styles.editText}>Ndrysho</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.status}>{statusLabels[project.status]}</Text>
      <View style={styles.progressRow}>
        <Text style={styles.muted}>Progresi i projektit</Text>
        <Text style={styles.progress}>
          {calculateProjectProgress(project.progress)}%
        </Text>
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            { width: `${calculateProjectProgress(project.progress)}%` },
          ]}
        />
      </View>
      {project.description && (
        <Text style={styles.description}>{project.description}</Text>
      )}

      <View style={styles.heading}>
        <View style={styles.copy}>
          <Text style={styles.strongLabel}>Vendndodhja në raport</Text>
          <Text style={styles.subtitle}>
            {project.require_report_location
              ? "Kërkohet për çdo raport të ri. Vetëm autori dhe administratorët e shohin pikën."
              : "E çaktivizuar. Raportet e reja nuk do të ruajnë koordinata."}
          </Text>
        </View>
        {project.my_role === "owner_admin" && (
          <Switch
            disabled={saving || !!project.archived_at}
            accessibilityLabel="Kërko vendndodhjen në raporte"
            value={project.require_report_location}
            onValueChange={(v) => void changeRule(v)}
          />
        )}
      </View>
      {!!project.archived_at && (
        <Text style={styles.strongLabel}>Projekt i arkivuar</Text>
      )}
      {project.my_role === "owner_admin" && project.status === "Completed" && (
        <>
          <Text style={styles.subtitle}>
            Arkivi ruan historikun dhe bllokon raportet dhe shpenzimet e reja.
            Mund ta rikthesh projektin kur të duash.
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={() => void toggleArchive()}
            style={styles.editButton}
          >
            <Text style={styles.editText}>
              {project.archived_at ? "Rikthe projektin" : "Arkivo projektin"}
            </Text>
          </Pressable>
        </>
      )}
      {!!error && !visible && <Text style={styles.error}>{error}</Text>}
      <Modal
        animationType="slide"
        onRequestClose={() => {
          if (!saving) setVisible(false);
        }}
        transparent
        visible={visible}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <FormScrollView contentContainerStyle={styles.form}>
              <Text style={styles.title}>Ndrysho projektin</Text>
              <Field
                label="Emri i projektit *"
                value={name}
                onChangeText={setName}
                styles={styles}
                maxLength={160}
              />
              <Field
                label="Lokacioni"
                value={location}
                onChangeText={setLocation}
                styles={styles}
                maxLength={240}
              />
              <Field
                label="Përshkrimi"
                value={description}
                onChangeText={setDescription}
                styles={styles}
                maxLength={3000}
                multiline
              />
              <Text style={styles.label}>Statusi</Text>
              <View style={styles.statusOptions}>
                {projectStatuses.map((option) => (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected: status === option }}
                    onPress={() => setStatus(option)}
                    style={[
                      styles.statusOption,
                      status === option && styles.statusSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        status === option && styles.statusTextSelected,
                      ]}
                    >
                      {statusLabels[option]}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {error && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              )}
              <View style={styles.actions}>
                <Pressable
                  disabled={saving}
                  onPress={() => setVisible(false)}
                  style={styles.cancel}
                >
                  <Text style={styles.cancelText}>Anulo</Text>
                </Pressable>
                <Pressable
                  disabled={saving}
                  onPress={() => void save()}
                  style={styles.save}
                >
                  {saving ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.saveText}>Ruaj</Text>
                  )}
                </Pressable>
              </View>
            </FormScrollView>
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
  maxLength,
  multiline = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  styles: ReturnType<typeof makeStyles>;
  maxLength: number;
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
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
  const c = {
    surface: dark ? "#17212b" : "#fff",
    text: dark ? "#f1f5f9" : "#1e293b",
    muted: dark ? "#a4b1bf" : "#64748b",
    border: dark ? "#334250" : "#dbe3eb",
    accent: dark ? "#94b6dc" : "#355d86",
    background: dark ? "#0e151d" : "#f5f7fa",
    error: dark ? "#ff9d91" : "#a33b32",
  };
  return StyleSheet.create({
    strongLabel: { color: c.text, fontWeight: "600" },
    panel: {
      padding: 16,
      borderRadius: 16,
      backgroundColor: c.surface,
      gap: 12,
    },
    heading: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
    copy: { flex: 1 },
    title: { color: c.text, fontSize: 21, fontWeight: "700" },
    subtitle: { color: c.muted, marginTop: 5, fontSize: 13 },
    editButton: {
      minHeight: 38,
      justifyContent: "center",
      paddingHorizontal: 12,
      borderRadius: 9,
      backgroundColor: "#355d86",
    },
    editText: { color: "#fff", fontWeight: "700" },
    status: { color: c.accent, fontWeight: "700" },
    progressRow: { flexDirection: "row", justifyContent: "space-between" },
    muted: { color: c.muted, fontSize: 13 },
    progress: { color: c.text, fontWeight: "700" },
    track: {
      height: 8,
      borderRadius: 8,
      backgroundColor: c.background,
      overflow: "hidden",
    },
    fill: { height: 8, borderRadius: 8, backgroundColor: "#355d86" },
    description: { color: c.text, fontSize: 14, lineHeight: 21 },
    backdrop: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(4,10,18,0.58)",
    },
    sheet: {
      maxHeight: "92%",
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      backgroundColor: c.surface,
    },
    form: { padding: 20, paddingBottom: 36 },
    field: { gap: 6, marginTop: 12 },
    label: { color: c.muted, fontSize: 12, fontWeight: "600" },
    input: {
      minHeight: 44,
      paddingHorizontal: 11,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 9,
      color: c.text,
      backgroundColor: c.surface,
    },
    multiline: { minHeight: 80, textAlignVertical: "top", paddingVertical: 10 },
    statusOptions: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
    statusOption: {
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 16,
    },
    statusSelected: { borderColor: c.accent, backgroundColor: "#355d86" },
    statusText: { color: c.muted, fontSize: 12 },
    statusTextSelected: { color: "#fff", fontWeight: "700" },
    error: { color: c.error, fontSize: 13 },
    actions: {
      flexDirection: "row",
      justifyContent: "flex-end",
      gap: 9,
      marginTop: 16,
    },
    cancel: {
      minHeight: 42,
      justifyContent: "center",
      paddingHorizontal: 14,
      borderRadius: 9,
      backgroundColor: c.background,
    },
    cancelText: { color: c.text, fontWeight: "600" },
    save: {
      minHeight: 42,
      minWidth: 90,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 14,
      borderRadius: 9,
      backgroundColor: "#355d86",
    },
    saveText: { color: "#fff", fontWeight: "700" },
  });
}
