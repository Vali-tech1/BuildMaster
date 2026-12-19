import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Image,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link, Stack } from "expo-router";
import * as Linking from "expo-linking";
import {
  dergoLidhjenPerRikthim,
  dilNgaLlogaria,
  EmailLimitError,
  ExistingAccountError,
  eshteLidhjeRikthimi,
  getInvitationCodeFromAuthUrl,
  hyNeLlogari,
  krijoLlogari,
  ndryshoFjalekalimin,
  trajtoLidhjenAuth,
} from "@/data/hyrja";
import { useSesioni } from "@/auth/sesioni";
import {
  acceptCompanyInvitation,
  setDefaultOrganization,
} from "@/data/organizations";

type AuthMode = "login" | "signup" | "forgot" | "updatePassword";

export default function HyrjaScreen() {
  const isDark = useColorScheme() === "dark";
  const {
    authLink,
    setAuthLink,
    setPasswordRecoveryPending,
    setInvitationAcceptancePending,
  } = useSesioni();
  const [mode, setMode] = useState<AuthMode>(() =>
    Platform.OS === "web" &&
    typeof window !== "undefined" &&
    !authLink &&
    new URLSearchParams(window.location.search).get("reset") === "1"
      ? "forgot"
      : "login",
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [visible, setVisible] = useState(false);
  function switchMode(next: AuthMode) {
    setMode(next);
    setVisible(false);
    setPassword("");
    setConfirmPassword("");
    setError(null);
    setMessage(null);
  }
  const [emailPaused, setEmailPaused] = useState(false);
  const pauseSubmit = emailPaused && (mode === "signup" || mode === "forgot");
  useEffect(() => {
    if (!emailPaused) return;
    const timer = setTimeout(() => setEmailPaused(false), 60000);
    return () => clearTimeout(timer);
  }, [emailPaused]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (
      Platform.OS === "web" &&
      !authLink &&
      new URLSearchParams(window.location.search).get("reset") === "1"
    ) {
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname,
      );
    }
  }, [authLink]);

  const processedLinks = useRef(new Set<string>());

  useEffect(() => {
    if (!authLink || processedLinks.current.has(authLink)) return;

    async function handleAuthLink(url: string) {
      if (processedLinks.current.has(url)) return;
      processedLinks.current.add(url);

      let isRecovery = false;
      let invitationCode: string | null = null;

      try {
        isRecovery = eshteLidhjeRikthimi(url);
        invitationCode = getInvitationCodeFromAuthUrl(url);

        if (invitationCode) {
          setInvitationAcceptancePending(true);
        }

        const result = await trajtoLidhjenAuth(url);
        if (invitationCode) {
          if (!result)
            throw new Error(
              "Ftesa nuk u verifikua. Kërko një kod nga drejtuesi.",
            );
          const organizationId = await acceptCompanyInvitation(invitationCode);
          await setDefaultOrganization(organizationId);
          setInvitationAcceptancePending(false);
          setPasswordRecoveryPending(true);
          switchMode("updatePassword");
          setMessage(
            "U bashkove me kompaninë. Vendos fjalëkalimin për hyrjet e ardhshme.",
          );
          return;
        }

        if (!result) {
          if (isRecovery) {
            setPasswordRecoveryPending(false);
            setMode("login");
          }
          return;
        }

        if (result === "recovery") {
          setPasswordRecoveryPending(true);
          switchMode("updatePassword");
          setMessage("Lidhja u verifikua. Vendos fjalëkalimin e ri.");
        } else {
          setMessage("Emaili u verifikua. Tani mund të hysh në llogari.");
        }
      } catch (cause) {
        if (invitationCode) {
          setInvitationAcceptancePending(false);
        }
        if (isRecovery) {
          setPasswordRecoveryPending(false);
          setMode("login");
        }
        setError(
          cause instanceof Error
            ? cause.message
            : "Lidhja nuk u verifikua. Kërko një lidhje të re.",
        );
      }
    }

    void handleAuthLink(authLink).finally(() => {
      setAuthLink(null);
      if (Platform.OS === "web")
        window.history.replaceState(null, "", window.location.pathname);
    });
  }, [
    authLink,
    setAuthLink,
    setInvitationAcceptancePending,
    setPasswordRecoveryPending,
  ]);

  async function handleSubmit() {
    const normalizedEmail = email.trim().toLowerCase();
    if (busy || authLink || pauseSubmit) return;
    if (mode === "signup" && !fullName.trim()) {
      setError("Shkruaj emrin dhe mbiemrin.");
      return;
    }
    if (
      (mode === "signup" || mode === "updatePassword") &&
      password.length < 8
    ) {
      setError("Përdor të paktën 8 karaktere në fjalëkalim.");
      return;
    }
    if (mode !== "updatePassword" && !normalizedEmail) {
      setError("Shkruaj emailin.");
      return;
    }

    if (mode === "login" || mode === "signup" || mode === "updatePassword") {
      if (!password) {
        setError("Plotëso fjalëkalimin.");
        return;
      }
      if (
        (mode === "signup" || mode === "updatePassword") &&
        password !== confirmPassword
      ) {
        setError("Fjalëkalimet nuk përputhen.");
        return;
      }
    }

    setBusy(true);
    setError(null);
    setMessage(null);

    try {
      if (mode === "signup") {
        const session = await krijoLlogari(
          normalizedEmail,
          password,
          Linking.createURL("hyrja"),
          fullName,
        );
        if (!session) {
          setEmailPaused(true);
          switchMode("login");
        }
        setMessage(
          session
            ? "Llogaria u krijua dhe hyrja u krye."
            : "Kontrollo emailin dhe konfirmo llogarinë. Pas hyrjes mund të krijosh kompaninë.",
        );
      } else if (mode === "login") {
        await hyNeLlogari(normalizedEmail, password);
      } else if (mode === "forgot") {
        await dergoLidhjenPerRikthim(
          normalizedEmail,
          Linking.createURL("hyrja"),
        );
        setEmailPaused(true);
        setMessage(
          "Nëse ky email ka llogari, do të marrësh një lidhje. Hape në pajisjen ku po përdor BuildMaster, shkruaj dy herë fjalëkalimin e ri dhe shtyp “Ruaj fjalëkalimin”.",
        );
      } else {
        await ndryshoFjalekalimin(password);
        setPasswordRecoveryPending(false);
        Alert.alert("Fjalëkalimi u ndryshua", "Tani je kyçur në llogari.");
      }
    } catch (cause) {
      if (cause instanceof EmailLimitError) setEmailPaused(true);
      if (cause instanceof ExistingAccountError) switchMode("login");
      setError(
        cause instanceof Error
          ? cause.message
          : "Ndodhi një gabim. Provo përsëri.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function cancelPasswordRecovery() {
    setBusy(true);
    setError(null);
    try {
      await dilNgaLlogaria();
      setPasswordRecoveryPending(false);
      setMode("login");
      setPassword("");
      setConfirmPassword("");
      setMessage(null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Dalja dështoi. Provo përsëri.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, isDark && styles.safeAreaDark]}>
      <Stack.Screen options={{ title: "Hyrja", headerShown: false }} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.keyboard}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            paddingVertical: 24,
          }}
        >
          <View style={[styles.card, isDark && styles.cardDark]}>
            <Image
              source={require("@/assets/images/buildmaster-icon.png")}
              style={{
                width: 62,
                height: 62,
                borderRadius: 15,
                marginBottom: 14,
              }}
            />
            <Text style={[styles.title, isDark && styles.textDark]}>
              BuildMaster
            </Text>
            <Text style={[styles.subtitle, isDark && styles.subTitleDark]}>
              {mode === "signup"
                ? "Krijo llogarinë personale. Kompaninë e krijon pas hyrjes."
                : mode === "forgot"
                  ? "Rikthe fjalëkalimin"
                  : mode === "updatePassword"
                    ? "Vendos fjalëkalim të ri"
                    : "Hyr në llogarinë tënde"}
            </Text>

            {mode === "forgot" && !message && (
              <Text style={[styles.subtitle, isDark && styles.subTitleDark]}>
                Shkruaj emailin e llogarisë personale. Hape lidhjen më të fundit
                në këtë pajisje për të vendosur fjalëkalimin e ri.
              </Text>
            )}
            {mode === "signup" && (
              <>
                <Text style={[styles.label, isDark && styles.subTitleDark]}>
                  Emri dhe mbiemri
                </Text>
                <TextInput
                  style={[styles.input, isDark && styles.inputDark]}
                  accessibilityLabel="Emri dhe mbiemri"
                  autoComplete="name"
                  value={fullName}
                  onChangeText={setFullName}
                  maxLength={100}
                />
              </>
            )}
            {mode !== "updatePassword" && (
              <>
                <Text style={[styles.label, isDark && styles.subTitleDark]}>
                  Email
                </Text>
                <TextInput
                  accessibilityLabel="Email"
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  keyboardType="email-address"
                  onChangeText={setEmail}
                  placeholder="emri@example.com"
                  placeholderTextColor={isDark ? "#91a0b0" : "#7a8795"}
                  style={[styles.input, isDark && styles.inputDark]}
                  textContentType="emailAddress"
                  value={email}
                />
              </>
            )}

            {mode !== "forgot" && (
              <>
                <Text style={[styles.label, isDark && styles.subTitleDark]}>
                  {mode === "updatePassword"
                    ? "Fjalëkalimi i ri"
                    : "Fjalëkalimi"}
                </Text>
                <TextInput
                  accessibilityLabel={
                    mode === "updatePassword"
                      ? "Fjalëkalimi i ri"
                      : "Fjalëkalimi"
                  }
                  autoCapitalize="none"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  onChangeText={setPassword}
                  placeholder={
                    mode === "updatePassword"
                      ? "Fjalëkalimi i ri"
                      : "Fjalëkalimi"
                  }
                  placeholderTextColor={isDark ? "#91a0b0" : "#7a8795"}
                  secureTextEntry={!visible}
                  autoCorrect={false}
                  style={[styles.input, isDark && styles.inputDark]}
                  textContentType={
                    mode === "login" ? "password" : "newPassword"
                  }
                  onSubmitEditing={
                    mode === "login" ? () => void handleSubmit() : undefined
                  }
                  value={password}
                />
              </>
            )}

            {(mode === "signup" || mode === "updatePassword") && (
              <>
                <Text style={[styles.label, isDark && styles.subTitleDark]}>
                  Konfirmo fjalëkalimin
                </Text>
                <TextInput
                  accessibilityLabel="Konfirmo fjalëkalimin"
                  autoCapitalize="none"
                  autoComplete="new-password"
                  onChangeText={setConfirmPassword}
                  placeholder="Konfirmo fjalëkalimin"
                  placeholderTextColor={isDark ? "#91a0b0" : "#7a8795"}
                  secureTextEntry={!visible}
                  autoCorrect={false}
                  style={[styles.input, isDark && styles.inputDark]}
                  textContentType="newPassword"
                  value={confirmPassword}
                />
              </>
            )}

            {mode !== "forgot" && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setVisible((v) => !v)}
                style={{ alignSelf: "flex-end", paddingVertical: 10 }}
              >
                <Text style={[styles.modeText, isDark && styles.subTitleDark]}>
                  {visible ? "Fshih fjalëkalimin" : "Shfaq fjalëkalimin"}
                </Text>
              </Pressable>
            )}
            {error && <Text style={styles.error}>{error}</Text>}
            {message && <Text style={styles.message}>{message}</Text>}

            <Pressable
              accessibilityRole="button"
              disabled={busy || !!authLink || pauseSubmit}
              onPress={() => void handleSubmit()}
              style={({ pressed }) => [
                styles.submitButton,
                (pressed || busy || pauseSubmit) && styles.pressed,
              ]}
            >
              {busy ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.submitText}>
                  {pauseSubmit
                    ? "Prit para kërkesës tjetër"
                    : mode === "signup"
                      ? "Krijo llogari"
                      : mode === "forgot"
                        ? "Dërgo lidhjen"
                        : mode === "updatePassword"
                          ? "Ruaj fjalëkalimin"
                          : "Hyr"}
                </Text>
              )}
            </Pressable>

            {mode === "login" && (
              <>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    switchMode("forgot");
                  }}
                  style={styles.modeButton}
                >
                  <Text
                    style={[styles.modeText, isDark && styles.subTitleDark]}
                  >
                    {error
                      ? "Rikthe fjalëkalimin me email"
                      : "Ke harruar fjalëkalimin?"}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    switchMode("signup");
                  }}
                  style={styles.modeButton}
                >
                  <Text
                    style={[styles.modeText, isDark && styles.subTitleDark]}
                  >
                    Nuk ke llogari? Regjistrohu
                  </Text>
                </Pressable>
              </>
            )}

            {(mode === "signup" || mode === "forgot") && (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => {
                  switchMode("login");
                }}
                style={styles.modeButton}
              >
                <Text style={[styles.modeText, isDark && styles.subTitleDark]}>
                  Ke llogari? Hyr
                </Text>
              </Pressable>
            )}

            {mode === "updatePassword" && (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void cancelPasswordRecovery()}
                style={styles.modeButton}
              >
                <Text style={[styles.modeText, isDark && styles.subTitleDark]}>
                  Anulo rikthimin
                </Text>
              </Pressable>
            )}
            <Link
              href="./privatesia"
              style={[
                styles.modeText,
                { textAlign: "center", marginTop: 20 },
                isDark && styles.subTitleDark,
              ]}
            >
              Privatësia e të dhënave
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "#f5f7fa",
  },
  safeAreaDark: { backgroundColor: "#0e151d" },
  keyboard: { flex: 1, justifyContent: "center", padding: 20 },
  card: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    padding: 24,
    borderRadius: 20,
    backgroundColor: "#ffffff",
  },
  cardDark: { backgroundColor: "#17212b" },
  title: { color: "#1e293b", fontSize: 28, fontWeight: "700" },
  subtitle: { marginTop: 6, marginBottom: 22, color: "#64748b", fontSize: 15 },
  textDark: { color: "#f1f5f9" },
  subTitleDark: { color: "#bac7d5" },
  label: { marginBottom: 6, color: "#334155", fontSize: 13, fontWeight: "600" },
  input: {
    minHeight: 48,
    marginBottom: 16,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    color: "#1e293b",
    backgroundColor: "#ffffff",
  },
  inputDark: {
    borderColor: "#3d4b5a",
    color: "#f1f5f9",
    backgroundColor: "#101922",
  },
  submitButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
    borderRadius: 10,
    backgroundColor: "#355d86",
  },
  submitText: { color: "#ffffff", fontSize: 15, fontWeight: "700" },
  pressed: { opacity: 0.75 },
  modeButton: { alignItems: "center", marginTop: 18, padding: 8 },
  modeText: { color: "#355d86", fontSize: 14, fontWeight: "600" },
  error: { marginBottom: 12, color: "#a33b32", fontSize: 13, lineHeight: 19 },
  message: { marginBottom: 12, color: "#247248", fontSize: 13, lineHeight: 19 },
});
