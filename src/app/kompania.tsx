import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { ButoniDil } from "@/components/ButoniDil";
import { useSesioni } from "@/auth/sesioni";
import { getProjects } from "@/data/projects";
import {
  renameCompany,
  acceptCompanyInvitation,
  assignProjectMember,
  createCompanyInvitation,
  createOrganization,
  getMyOrganizations,
  getRoster,
  manageMember,
  revokeInvitation,
  setDefaultOrganization,
} from "@/data/organizations";
import type { OrganizationMembership, ProjectRole } from "@/data/organizations";
import type { SupabaseProject } from "@/data/supabaseProject.types";
import { roleLabels } from "@/utils/construction-project";

const roles: ProjectRole[] = [
  "worker",
  "site_supervisor",
  "project_manager",
  "finance",
];
type Tab = "members" | "invite" | "company";
type Roster = Awaited<ReturnType<typeof getRoster>>;
type Decision = { label: string; commit: () => Promise<void> };

export default function CompanyScreen() {
  const router = useRouter();
  const { session } = useSesioni();
  const dark = useColorScheme() === "dark";
  const [companies, setCompanies] = useState<OrganizationMembership[]>([]);
  const [projects, setProjects] = useState<SupabaseProject[]>([]);
  const [projectId, setProjectId] = useState("");
  const [roster, setRoster] = useState<Roster | null>(null);
  const [tab, setTab] = useState<Tab>("members");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [employee, setEmployee] = useState("");
  const [newName, setNewName] = useState("");
  const [email, setEmail] = useState("");
  const [method, setMethod] = useState<"code" | "email">("code");
  const [scope, setScope] = useState<"company" | "project">("company");
  const [role, setRole] = useState<ProjectRole>("worker");
  const [invite, setInvite] = useState("");
  const [filter, setFilter] = useState("");
  const [decision, setDecision] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const org = companies.find((c) => c.is_default) ?? companies[0];
  const admin = org?.organization_role === "owner_admin";
  const project = projects.find((p) => p.id === projectId);
  const title = [styles.sectionTitle, dark && styles.textDark];
  const hint = [styles.hint, dark && styles.mutedDark];
  const card = [styles.card, dark && styles.cardDark];
  const input = [styles.input, dark && styles.inputDark];

  const reload = useCallback(async (preferredProject?: string) => {
    setRoster(null);
    setProjects([]);
    setProjectId("");
    const list = await getMyOrganizations();
    const current = list.find((c) => c.is_default) ?? list[0];
    setCompanies(list);
    if (!current) return;
    const sites = await getProjects(current.organization_id);
    const selected = sites.find((p) => p.id === preferredProject) ?? sites[0];
    setProjects(sites);
    setProjectId(selected?.id ?? "");
    if (current.organization_role === "owner_admin")
      setRoster(await getRoster(current.organization_id, selected?.id));
  }, []);
  const run = useCallback(async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    setDecision(null);
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Veprimi dështoi. Provo përsëri.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void run(() => reload());
    }, [run, reload]),
  );
  function switchTab(next: Tab) {
    setTab(next);
    setError("");
    setMessage("");
    setDecision(null);
    setInvite("");
    setScope(project ? "project" : "company");
    setRole("worker");
    setEmployee("");
    setNewName("");
    setEmail("");
    setFilter("");
  }
  async function activate(id: string) {
    try {
      await setDefaultOrganization(id);
    } catch (e) {
      await reload();
      throw e;
    }
    switchTab("members");
    await reload();
  }
  async function join(create: boolean) {
    if (!create && !code.trim()) throw new Error("Shkruaj kodin e ftesës.");
    const id = create
      ? await createOrganization(name)
      : await acceptCompanyInvitation(code);
    setName("");
    setCode("");
    setMessage(create ? "Kompania u krijua." : "Ftesa u pranua.");
    await activate(id);
    if (create) {
      router.dismissTo("/");
      return;
    }
    setMessage("U bashkove me kompaninë.");
  }
  async function inviteWorker() {
    if (!org || !roster) return;
    setInvite("");
    const address = email.trim().toLowerCase();
    if (!employee.trim())
      throw new Error("Shkruaj emrin dhe mbiemrin e punonjësit.");
    if (
      (method === "email" || address) &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)
    )
      throw new Error("Shkruaj emailin e saktë të punonjësit.");
    if (scope === "project" && !project) throw new Error("Zgjidh një projekt.");
    if (
      address &&
      roster?.members.some((m) => m.email?.toLowerCase() === address)
    )
      throw new Error("Ky person është anëtar. Ndrysho rolin te Stafi.");
    if (scope === "project" && role !== "worker" && !address)
      throw new Error("Për këtë rol, lidhe kodin me emailin e punonjësit.");
    const result = await createCompanyInvitation({
      organizationId: org.organization_id,
      projectId: scope === "project" ? projectId : null,
      email: address || null,
      employeeName: employee.trim(),
      projectRole: scope === "project" ? role : null,
      invitationType: method,
    });
    setEmail("");
    setEmployee("");
    if ("invitationCode" in result) {
      setInvite(result.invitationCode);
      setMessage(
        "Kodi vlen 7 ditë për një përdorim. Dërgoja privatisht punonjësit.",
      );
    } else setMessage("Ftesa u dërgua me email.");
    await reload(projectId);
  }
  function confirm(label: string, change: () => Promise<void>) {
    setDecision({
      label,
      commit: async () => {
        await change();
        setInvite("");
        setMessage("Ndryshimi u ruajt.");
        await reload(projectId);
      },
    });
  }
  const visibleMembers =
    roster?.members.filter((m) =>
      (m.display_name + " " + (m.email ?? ""))
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
    ) ?? [];
  const projectSelector =
    projects.length > 0 ? (
      <View style={styles.chips}>
        {projects.map((p) => (
          <Choice
            key={p.id}
            label={p.name}
            selected={p.id === projectId}
            onPress={() => void run(() => reload(p.id))}
          />
        ))}
      </View>
    ) : (
      <Text style={hint}>
        Shto një projekt te Projektet për të caktuar role në kantier.
      </Text>
    );
  return (
    <SafeAreaView style={[styles.safeArea, dark && styles.safeAreaDark]}>
      <Stack.Screen options={{ headerShown: false }} />
      <View
        style={[
          styles.header,
          {
            width: "100%",
            maxWidth: 800,
            alignSelf: "center",
            padding: 16,
            alignItems: "center",
          },
        ]}
      >
        <View style={styles.headerText}>
          <Text style={[styles.title, dark && styles.textDark]}>Ekipi</Text>
          <Text style={hint}>{session?.user.email}</Text>
        </View>
        {!!org && (
          <Pressable
            accessibilityRole="button"
            style={styles.secondaryButton}
            onPress={() => router.dismissTo("/")}
          >
            <Text style={styles.secondaryButtonText}>Projektet</Text>
          </Pressable>
        )}
        <ButoniDil />
      </View>
      {busy && <ActivityIndicator color="#5488bc" />}
      {!!error && (
        <Text
          accessibilityRole="alert"
          style={[
            styles.error,
            dark && styles.errorDark,
            { paddingHorizontal: 16, textAlign: "center" },
          ]}
        >
          {error}
        </Text>
      )}
      {!!message && (
        <Text
          accessibilityLiveRegion="polite"
          style={[
            styles.message,
            dark && styles.messageDark,
            { paddingHorizontal: 16, textAlign: "center" },
          ]}
        >
          {message}
        </Text>
      )}
      {decision && (
        <View style={[card, { margin: 12 }]}>
          <Text style={title}>{decision.label}</Text>
          <View style={styles.chips}>
            <ActionButton
              label="Konfirmo"
              disabled={busy}
              onPress={() => void run(decision.commit)}
            />
            <Choice
              label="Anulo"
              selected={false}
              onPress={() => setDecision(null)}
            />
          </View>
        </View>
      )}
      <ScrollView
        pointerEvents={busy || decision ? "none" : "auto"}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={card}>
          <Text style={title}>
            {org?.organization_name ?? "Mirë se erdhe në BuildMaster"}
          </Text>
          {!org && !busy && !error && (
            <Text style={hint}>
              Ke hyrë në llogari. Krijo kompaninë tënde ose përdor kodin e
              ftesës për t’u bashkuar me ekipin.
            </Text>
          )}
          {org && (
            <Text style={hint}>
              {roster?.founder
                ? "Themelues dhe administrator"
                : admin
                  ? "Administrator"
                  : "Anëtar"}{" "}
              · {projects.length} projekte të dukshme
            </Text>
          )}
          {companies.length > 1 && (
            <View style={styles.chips}>
              {companies.map((c) => (
                <Choice
                  key={c.organization_id}
                  label={c.organization_name}
                  selected={org === c}
                  onPress={() => void run(() => activate(c.organization_id))}
                />
              ))}
            </View>
          )}
          <View style={styles.chips}>
            {admin && (
              <>
                <Choice
                  label="Stafi"
                  selected={tab === "members"}
                  onPress={() => switchTab("members")}
                />
                <Choice
                  label="+ Punonjës"
                  selected={tab === "invite"}
                  onPress={() => switchTab("invite")}
                />
              </>
            )}
            {org && (
              <Choice
                label="Krijo ose bashkohu"
                selected={tab === "company"}
                onPress={() => switchTab("company")}
              />
            )}
            <Choice
              label="Rifresko"
              selected={false}
              onPress={() => void run(() => reload(projectId))}
            />
          </View>
        </View>
        {(!org || tab === "company") && (
          <>
            {roster?.founder && org && (
              <View style={card}>
                <Text style={title}>Emri i kompanisë aktive</Text>
                <TextInput
                  accessibilityLabel="Emri i ri"
                  style={input}
                  placeholder={org.organization_name}
                  placeholderTextColor="#8495a9"
                  value={newName}
                  onChangeText={setNewName}
                  maxLength={160}
                />
                <ActionButton
                  disabled={busy || !newName.trim()}
                  label="Ndrysho emrin"
                  onPress={() =>
                    confirm(
                      "Ta ndryshosh emrin në " + newName.trim() + "?",
                      async () => {
                        await renameCompany(org.organization_id, newName);
                        setNewName("");
                      },
                    )
                  }
                />
              </View>
            )}
            <View style={card}>
              <Text style={title}>Krijo kompani</Text>
              <Text style={hint}>
                Si themelues do të menaxhosh stafin, projektet dhe financat.
              </Text>
              <TextInput
                accessibilityLabel="Emri i kompanisë"
                value={name}
                onChangeText={setName}
                placeholder="Emri i kompanisë"
                placeholderTextColor="#8495a9"
                maxLength={160}
                style={input}
              />
              <ActionButton
                label="Krijo kompani"
                disabled={busy || !name.trim()}
                onPress={() => void run(() => join(true))}
              />
            </View>
            <View style={card}>
              <Text style={title}>Bashkohu me kod</Text>
              <Text style={hint}>
                Përdor kodin që të dha drejtuesi. Nëse ftesa ka email, hyr me
                atë llogari.
              </Text>
              <TextInput
                accessibilityLabel="Kodi i ftesës"
                placeholder="Ngjit kodin e ftesës"
                placeholderTextColor="#8495a9"
                autoCapitalize="none"
                autoCorrect={false}
                value={code}
                onChangeText={setCode}
                style={input}
              />
              <ActionButton
                label="Prano ftesën"
                disabled={busy || !code.trim()}
                onPress={() => void run(() => join(false))}
              />
            </View>
          </>
        )}
        {org && !admin && tab !== "company" && (
          <View style={card}>
            <Text style={title}>Caktimet e mia</Text>
            {!projects.length && (
              <Text style={hint}>
                Kërko nga administratori të të caktojë në një projekt.
              </Text>
            )}
            {projects.map((p) => (
              <Text key={p.id} style={hint}>
                {p.name} · {roleLabels[p.my_role]}
              </Text>
            ))}
          </View>
        )}
        {org && admin && tab === "invite" && (
          <>
            <View style={card}>
              <Text style={title}>Regjistro punonjës</Text>
              <Text style={hint}>
                Punonjësi hyn ose krijon llogarinë e vet. Pas pranimit të ftesës
                shfaqet te Stafi.
              </Text>
              <View style={styles.chips}>
                <Choice
                  label="Vetëm kompani"
                  selected={scope === "company"}
                  onPress={() => setScope("company")}
                />
                {!!project && (
                  <Choice
                    label="Me rol në projekt"
                    selected={scope === "project"}
                    onPress={() => setScope("project")}
                  />
                )}
              </View>
              {scope === "project" && (
                <>
                  <Text style={hint}>Projekti</Text>
                  {projectSelector}
                  <Text style={hint}>Roli</Text>
                  <View style={styles.chips}>
                    {roles.map((r) => (
                      <Choice
                        key={r}
                        label={roleLabels[r]}
                        selected={r === role}
                        onPress={() => setRole(r)}
                      />
                    ))}
                  </View>
                  <Text style={hint}>
                    {role === "worker"
                      ? "Dërgon raporte me foto dhe sheh historikun."
                      : role === "site_supervisor"
                        ? "Raporton punën dhe regjistron shpenzimet e veta."
                        : role === "finance"
                          ? "Sheh financat dhe shqyrton shpenzimet."
                          : "Menaxhon projektin, raportet dhe financat."}
                  </Text>
                </>
              )}
              <View style={styles.chips}>
                <Choice
                  label="Kod personal"
                  selected={method === "code"}
                  onPress={() => setMethod("code")}
                />
                <Choice
                  label="Email automatik"
                  selected={method === "email"}
                  onPress={() => setMethod("email")}
                />
              </View>
              <Text style={hint}>
                {method === "code"
                  ? "Për siguri lidhe kodin me email. Pa email mund ta pranojë kushdo që e ka kodin."
                  : "Për përdorues të rinj. Për një llogari ekzistuese përdor kodin."}
              </Text>
              <TextInput
                accessibilityLabel="Emri i punonjësit"
                value={employee}
                maxLength={100}
                onChangeText={setEmployee}
                placeholder="Emri dhe mbiemri i punonjësit"
                placeholderTextColor="#8495a9"
                style={input}
              />
              <TextInput
                accessibilityLabel="Email i punonjësit"
                placeholder="Email i punonjësit"
                placeholderTextColor="#8495a9"
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
                style={input}
              />
              <ActionButton
                disabled={busy || !roster}
                label={method === "code" ? "Krijo kod" : "Dërgo ftesën"}
                onPress={() => void run(inviteWorker)}
              />
              {!!invite && (
                <View style={styles.codeBox}>
                  <Text selectable style={styles.codeText}>
                    {invite}
                  </Text>
                  {Platform.OS !== "web" && (
                    <ActionButton
                      label="Ndaj kodin"
                      disabled={busy}
                      onPress={() =>
                        void Share.share({
                          message:
                            org.organization_name +
                            " · BuildMaster · Ekipi → Bashkohu me kod\n" +
                            invite,
                        }).catch(() => setError("Kopjo kodin manualisht."))
                      }
                    />
                  )}
                </View>
              )}
            </View>
            <View style={card}>
              <Text style={title}>
                Ftesa në pritje · {roster?.pending.length ?? 0}
              </Text>
              {roster?.pending.map((i) => (
                <View key={i.id} style={styles.member}>
                  <Text style={hint}>
                    {i.employee_name ? i.employee_name + " · " : ""}
                    {i.email ?? "Kod pa email"} ·{" "}
                    {i.project_role
                      ? roleLabels[i.project_role]
                      : i.organization_role === "owner_admin"
                        ? "Administrator"
                        : "Anëtar"}{" "}
                    ·{" "}
                    {projects.find((p) => p.id === i.project_id)?.name ??
                      org.organization_name}
                  </Text>
                  <Text style={hint}>
                    Skadon më{" "}
                    {new Date(i.expires_at).toLocaleDateString("en-GB")}
                  </Text>
                  <Choice
                    label="Anulo ftesën"
                    selected={false}
                    onPress={() =>
                      confirm("Ta anulosh këtë ftesë?", () =>
                        revokeInvitation(i.id),
                      )
                    }
                  />
                </View>
              ))}
            </View>
          </>
        )}

        {org && admin && tab === "members" && roster && (
          <View style={card}>
            <Text style={title}>Stafi · {roster.members.length}</Text>
            {projectSelector}
            <TextInput
              accessibilityLabel="Kërko punonjës"
              value={filter}
              onChangeText={setFilter}
              placeholder="Kërko me emër ose email"
              placeholderTextColor="#8495a9"
              style={input}
            />
            {!visibleMembers.length && (
              <Text style={hint}>Nuk u gjet asnjë anëtar.</Text>
            )}
            {visibleMembers.map((m) => {
              const self = m.user_id === session?.user.id;
              const manager = m.organization_role === "owner_admin";
              const change = (action: Parameters<typeof manageMember>[2]) =>
                manageMember(org.organization_id, m.user_id, action, projectId);
              return (
                <View key={m.user_id} style={styles.member}>
                  <Text style={[styles.memberName, dark && styles.textDark]}>
                    {m.display_name}
                    {self ? " · Ti" : ""}
                  </Text>
                  <Text style={hint}>
                    {m.email} ·{" "}
                    {manager
                      ? "Administrator"
                      : m.project_role
                        ? roleLabels[m.project_role]
                        : "Pa rol në projekt"}
                  </Text>
                  {!self && !manager && !!project && (
                    <View style={styles.chips}>
                      {roles.map((r) => (
                        <Choice
                          key={r}
                          selected={m.project_role === r}
                          label={roleLabels[r]}
                          onPress={() =>
                            confirm(
                              m.display_name +
                                " · " +
                                roleLabels[r] +
                                " te " +
                                project.name +
                                "?",
                              () =>
                                assignProjectMember(project.id, m.user_id, r),
                            )
                          }
                        />
                      ))}
                      {!!m.project_role && (
                        <Choice
                          label="Hiq nga projekti"
                          selected={false}
                          onPress={() =>
                            confirm(
                              "Ta heqësh " +
                                m.display_name +
                                " nga " +
                                project.name +
                                "?",
                              () => change("unassign"),
                            )
                          }
                        />
                      )}
                    </View>
                  )}
                  {!self && (!manager || roster.founder) && (
                    <View style={styles.chips}>
                      {roster.founder && (
                        <Choice
                          label={manager ? "Bëje anëtar" : "Bëje administrator"}
                          selected={false}
                          onPress={() =>
                            confirm(
                              manager
                                ? "T’ia heqësh administrimin e kompanisë " +
                                    m.display_name +
                                    "?"
                                : "T’i japësh " +
                                    m.display_name +
                                    " qasje në të gjitha projektet, vendndodhjet dhe financat?",
                              () => change(manager ? "member" : "owner_admin"),
                            )
                          }
                        />
                      )}
                      <Choice
                        label="Hiq nga kompania"
                        selected={false}
                        onPress={() =>
                          confirm(
                            "Ta heqësh " +
                              m.display_name +
                              " nga kompania dhe të gjitha projektet e saj?",
                            () => change("remove"),
                          )
                        }
                      />
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const isDark = useColorScheme() === "dark";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.choice,
        isDark && styles.choiceDark,
        selected && styles.choiceSelected,
      ]}
    >
      <Text
        style={[
          styles.choiceText,
          isDark && styles.choiceTextDark,
          selected && styles.choiceTextSelected,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function ActionButton({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.actionButton, disabled && styles.disabled]}
    >
      <Text style={styles.actionButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f5f7fa" },
  safeAreaDark: { backgroundColor: "#0e151d" },
  container: {
    width: "100%",
    maxWidth: 800,
    alignSelf: "center",
    padding: 16,
    paddingBottom: 36,
    gap: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 6,
  },
  headerText: { flex: 1 },
  title: { color: "#1e293b", fontSize: 24, fontWeight: "700" },
  subtitle: { marginTop: 6, color: "#64748b", fontSize: 14, lineHeight: 20 },
  card: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    gap: 10,
  },
  cardDark: {
    backgroundColor: "#17212b",
    borderWidth: 1,
    borderColor: "#2a3948",
  },
  sectionTitle: { color: "#26384a", fontSize: 17, fontWeight: "700" },
  label: { marginTop: 5, color: "#64748b", fontSize: 13, fontWeight: "600" },
  hint: { color: "#64748b", fontSize: 13, lineHeight: 19 },
  input: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    color: "#1e293b",
    backgroundColor: "#ffffff",
  },
  inputDark: {
    color: "#f1f5f9",
    backgroundColor: "#101820",
    borderColor: "#425466",
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: {
    paddingHorizontal: 10,
    minHeight: 42,
    justifyContent: "center",
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 18,
  },
  choiceDark: { borderColor: "#425466", backgroundColor: "#202e3b" },
  choiceSelected: { borderColor: "#355d86", backgroundColor: "#355d86" },
  choiceText: { color: "#45576a", fontSize: 12 },
  choiceTextDark: { color: "#d9e3ec" },
  choiceTextSelected: { color: "#ffffff", fontWeight: "700" },
  actionButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: "#355d86",
  },
  actionButtonText: { color: "#ffffff", fontWeight: "700" },
  disabled: { opacity: 0.6 },
  secondaryButton: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: "#355d86",
  },
  secondaryButtonText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  codeBox: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#eaf1f8",
  },
  codeText: { color: "#1e293b", fontWeight: "700", textAlign: "center" },
  member: {
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#d9e1e8",
    gap: 8,
  },
  memberText: { gap: 3 },
  memberName: { color: "#1e293b", fontWeight: "700" },
  error: { color: "#a33b32", fontSize: 13, lineHeight: 19 },
  errorDark: { color: "#ff9389" },
  message: { color: "#247248", fontSize: 13, lineHeight: 19 },
  messageDark: { color: "#7de0a5" },
  textDark: { color: "#f1f5f9" },
  mutedDark: { color: "#a4b1bf" },
});
