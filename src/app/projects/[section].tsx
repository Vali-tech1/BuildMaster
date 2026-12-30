import { getProjectById } from "@/data/projects";
import { DailyReportsPanel } from "@/components/DailyReportsPanel";
import { FormScrollView } from "@/components/FormScrollView";
import { ProjectExpensesPanel } from "@/components/ProjectExpensesPanel";
import { ProjectDetailsPanel } from "@/components/ProjectDetailsPanel";
import type { SupabaseProject } from "@/data/supabaseProject.types";
import type { ProjectSection } from "@/data/constructionProject.types";
import {
  calculateRemainingBudget,
  formatProjectCurrency,
} from "@/utils/construction-project";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const sectionTitles: Record<ProjectSection, string> = {
  details: "Hollësitë e projektit",
  finances: "Pasqyra financiare",
  reports: "Raportet ditore",
  expenses: "Shpenzimet e projektit",
};

function isProjectSection(
  section: string | undefined,
): section is ProjectSection {
  return (
    section === "details" ||
    section === "finances" ||
    section === "reports" ||
    section === "expenses"
  );
}

export default function ProjectSectionScreen() {
  const { id, section: rawSection } = useLocalSearchParams<{
    id?: string | string[];
    section?: string | string[];
  }>();
  const section = Array.isArray(rawSection) ? rawSection[0] : rawSection;
  const projectId = Array.isArray(id) ? id[0] : id;
  const [project, setProject] = useState<SupabaseProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const isDark = useColorScheme() === "dark";
  const styles = useMemo(() => createStyles(isDark), [isDark]);
  const sectionTitle = isProjectSection(section)
    ? sectionTitles[section]
    : "Projekti";

  useEffect(() => {
    let active = true;

    async function loadProject() {
      if (!projectId) {
        setError("Mungon ID-ja e projektit.");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const result = await getProjectById(projectId);
        if (active) {
          setProject(result);
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Nuk u arrit të ngarkohet projekti.",
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadProject();
    return () => {
      active = false;
    };
  }, [projectId, attempt]);

  return (
    <SafeAreaView edges={["bottom"]} style={styles.safeArea}>
      <Stack.Screen options={{ title: sectionTitle }} />
      <FormScrollView
        contentContainerStyle={styles.content}
        style={styles.scrollView}
      >
        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={styles.colors.accent} />
          </View>
        ) : error ? (
          <View style={styles.panel}>
            <Text accessibilityRole="alert" style={styles.bodyText}>
              {error}
            </Text>
            {!!projectId && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setAttempt((value) => value + 1)}
                style={{ paddingVertical: 12 }}
              >
                <Text style={[styles.bodyText, { fontWeight: "700" }]}>
                  Provo përsëri
                </Text>
              </Pressable>
            )}
          </View>
        ) : !project ? (
          <Text style={styles.bodyText}>Projekti nuk u gjet.</Text>
        ) : section === "details" ? (
          <ProjectDetailsPanel
            canEdit={
              project.my_role === "owner_admin" ||
              project.my_role === "project_manager"
            }
            onUpdated={setProject}
            project={project}
          />
        ) : section === "finances" ? (
          <>
            <FinancesContent project={project} styles={styles} />
            {project.budget !== null && (
              <ProjectExpensesPanel
                key={project.id}
                archived={!!project.archived_at}
                projectId={project.id}
                onLedgerChanged={async () =>
                  setProject(await getProjectById(project.id))
                }
              />
            )}
          </>
        ) : section === "reports" ? (
          project.my_role === "finance" ? (
            <Text style={styles.bodyText}>
              Roli i financës nuk ka qasje në raportet ditore.
            </Text>
          ) : (
            <DailyReportsPanel
              key={project.id}
              archived={!!project.archived_at}
              demo={project.is_demo}
              requireLocation={project.require_report_location}
              projectId={project.id}
              projectName={project.name}
            />
          )
        ) : section === "expenses" ? (
          <ProjectExpensesPanel
            archived={!!project.archived_at}
            key={project.id}
            projectId={project.id}
          />
        ) : (
          <Text style={styles.bodyText}>
            Kjo pjesë e projektit nuk është e disponueshme.
          </Text>
        )}
      </FormScrollView>
    </SafeAreaView>
  );
}

type ScreenStyles = ReturnType<typeof createStyles>;

function FinancesContent({
  project,
  styles,
}: {
  project: SupabaseProject;
  styles: ScreenStyles;
}) {
  if (project.budget === null || project.expenses === null) {
    return (
      <View style={styles.panel}>
        <Text style={styles.title}>Pasqyra financiare</Text>
        <Text style={styles.bodyText}>
          Roli yt në projekt nuk ka qasje në të dhënat financiare.
        </Text>
      </View>
    );
  }

  const remaining = calculateRemainingBudget(project.budget, project.expenses);
  const spendingPercent =
    project.budget > 0
      ? Math.round((project.expenses / project.budget) * 100)
      : 0;
  const boundedSpendingPercent = Math.min(100, Math.max(0, spendingPercent));

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Financat e projektit</Text>
      <Text style={styles.subtitle}>{project.name}</Text>
      <DetailRow
        label="Buxheti total"
        value={formatProjectCurrency(project.budget)}
        styles={styles}
      />
      <DetailRow
        label="Shpenzimet me ato në pritje"
        value={formatProjectCurrency(project.expenses)}
        styles={styles}
      />
      <DetailRow
        label="Buxheti i mbetur"
        value={formatProjectCurrency(remaining)}
        styles={styles}
        highlight
      />
      <View style={styles.progressHeader}>
        <Text style={styles.rowLabel}>Buxheti i shpenzuar</Text>
        <Text style={styles.rowValue}>
          {project.budget > 0 ? `${spendingPercent}%` : "Pa buxhet"}
        </Text>
      </View>
      {project.budget > 0 && (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Buxheti i shpenzuar"
          accessibilityValue={{
            min: 0,
            max: 100,
            now: boundedSpendingPercent,
          }}
          style={styles.progressTrack}
        >
          <View
            style={[
              styles.progressFill,
              { width: `${boundedSpendingPercent}%` },
            ]}
          />
        </View>
      )}
    </View>
  );
}

function DetailRow({
  label,
  value,
  styles,
  highlight = false,
}: {
  label: string;
  value: string;
  styles: ScreenStyles;
  highlight?: boolean;
}) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, highlight && styles.highlightValue]}>
        {value}
      </Text>
    </View>
  );
}

function createStyles(isDark: boolean) {
  const colors = {
    background: isDark ? "#0e151d" : "#f4f7fa",
    surface: isDark ? "#17212b" : "#ffffff",
    text: isDark ? "#f1f5f9" : "#182433",
    muted: isDark ? "#a4b1bf" : "#68788a",
    border: isDark ? "#334250" : "#e4eaf0",
    accent: isDark ? "#94b6dc" : "#355d86",
    accentSurface: isDark ? "#26394b" : "#edf3f9",
    track: isDark ? "#344454" : "#e8edf2",
  };

  return {
    colors,
    ...StyleSheet.create({
      safeArea: { flex: 1, backgroundColor: colors.background },
      scrollView: { flex: 1 },
      content: {
        flexGrow: 1,
        width: "100%",
        maxWidth: 680,
        alignSelf: "center",
        padding: 16,
      },
      panel: {
        padding: 18,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 18,
        backgroundColor: colors.surface,
      },
      loading: { paddingVertical: 28, alignItems: "center" },
      title: {
        color: colors.text,
        fontSize: 21,
        fontWeight: "700",
        lineHeight: 28,
      },
      subtitle: {
        marginTop: 5,
        marginBottom: 14,
        color: colors.muted,
        fontSize: 14,
      },
      statusBadge: {
        alignSelf: "flex-start",
        marginBottom: 12,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 20,
        backgroundColor: colors.accentSurface,
      },
      statusText: { color: colors.accent, fontSize: 12, fontWeight: "700" },
      detailRow: {
        minHeight: 48,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: colors.border,
      },
      rowLabel: { color: colors.muted, fontSize: 13, flexShrink: 1 },
      rowValue: {
        marginLeft: 12,
        color: colors.text,
        fontSize: 14,
        fontWeight: "600",
        textAlign: "right",
        flexShrink: 1,
      },
      highlightValue: { color: colors.accent },
      description: {
        marginTop: 12,
        color: colors.muted,
        fontSize: 14,
        lineHeight: 21,
      },
      progressHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        marginTop: 16,
        marginBottom: 8,
      },
      progressTrack: {
        height: 9,
        overflow: "hidden",
        borderRadius: 8,
        backgroundColor: colors.track,
      },
      progressFill: {
        height: "100%",
        borderRadius: 8,
        backgroundColor: colors.accent,
      },
      bodyText: { color: colors.muted, fontSize: 14, lineHeight: 21 },
    }),
  };
}
