import { useState, useEffect } from "react";
import {
  View,
  Text,
  Pressable,
  TextInput,
  StyleSheet,
  useColorScheme,
  ActivityIndicator,
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { FormScrollView } from "@/components/FormScrollView";
import { useSesioni } from "@/auth/sesioni";
import { clearOfflineData, supportsDrafts } from "@/data/offline";
import {
  closeAccount,
  disableNotifications,
  enableNotifications,
  hasNotifications,
} from "@/data/mobile-account";

export default function Account() {
  const { session } = useSesioni();
  const user = session?.user.id;
  const dark = useColorScheme() === "dark";
  const color = dark ? "#e3eef9" : "#19354f";
  const danger = dark ? "#ffafab" : "#9a332c";
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [panel, setPanel] = useState<"clear" | "delete" | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    if (user)
      void hasNotifications(user).then(
        (on) => {
          if (active) setEnabled(on);
        },
        () => {
          if (active) setError("Nuk u lexua gjendja e njoftimeve.");
        },
      );
    return () => {
      active = false;
    };
  }, [user]);
  function change(next: typeof panel) {
    setPanel(next);
    setPassword("");
    setConfirm("");
    setError("");
    setMessage("");
  }
  async function run(action: (id: string) => Promise<string>) {
    if (!user || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await action(user);
      change(null);
      setMessage(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Veprimi dështoi.");
    } finally {
      setBusy(false);
      setPassword("");
    }
  }
  function button(
    label: string,
    onPress: () => void,
    red = false,
    disabled = false,
  ) {
    return (
      <Pressable
        accessibilityRole="button"
        style={[
          s.button,
          {
            backgroundColor: red ? "#963b35" : "#29577e",
            opacity: busy || disabled ? 0.5 : 1,
          },
        ]}
        disabled={busy || disabled}
        onPress={onPress}
      >
        <Text
          style={{ color: "white", fontWeight: "700", textAlign: "center" }}
        >
          {label}
        </Text>
      </Pressable>
    );
  }
  const card = [s.card, { backgroundColor: dark ? "#192c3e" : "white" }];
  const text = [s.text, { color }];
  return (
    <SafeAreaView
      edges={["bottom"]}
      style={{ flex: 1, backgroundColor: dark ? "#0e1923" : "#f1f5f9" }}
    >
      <FormScrollView contentContainerStyle={s.container}>
        <Text style={[s.title, { color }]}>{session?.user.email}</Text>
        <View style={card}>
          <Text style={[s.title, { color }]}>Njoftimet e kantierit</Text>
          <Text style={text}>
            Kur je administrator, merr njoftime në këtë telefon për raportet dhe
            shpenzimet e reja të kolegëve. Pa emra, shuma ose fotografi.
          </Text>
          {button(
            enabled ? "Çaktivizo njoftimet" : "Aktivizo njoftimet",
            () =>
              void run(async (id) => {
                if (enabled) await disableNotifications(id);
                else await enableNotifications(id);
                setEnabled(!enabled);
                return enabled
                  ? "Njoftimet u çaktivizuan."
                  : "Telefoni u regjistrua për njoftime.";
              }),
          )}
          {supportsDrafts &&
            enabled &&
            button(
              "Cilësimet e telefonit",
              () =>
                void Linking.openSettings().catch(() =>
                  setError("Hap cilësimet e telefonit."),
                ),
            )}
        </View>
        {supportsDrafts && (
          <View style={card}>
            <Text style={[s.title, { color }]}>Të dhënat në telefon</Text>
            <Text style={text}>
              Draftet ruhen të enkriptuara për llogarinë tënde edhe pas daljes.
              Pastrimi heq draftet dhe listën lokale të projekteve vetëm nga ky
              telefon.
            </Text>
            {panel === "clear" ? (
              <>
                <Text style={{ color: danger }}>
                  Draftet e padërguara do të humbin përgjithmonë.
                </Text>
                {button(
                  "Fshi të gjitha draftet",
                  () =>
                    void run(async (id) => {
                      await clearOfflineData(id);
                      return "Draftet lokale u fshinë.";
                    }),
                  true,
                )}
                {button("Anulo", () => change(null))}
              </>
            ) : (
              button("Pastro draftet", () => change("clear"))
            )}
          </View>
        )}
        <View style={card}>
          <Text style={[s.title, { color: danger }]}>Fshirja e llogarisë</Text>
          <Text style={text}>
            Fshirja është e pakthyeshme. Humb hyrjen dhe anëtarësitë. Fshihen
            profili, pikat GPS të raporteve të tua, njoftimet dhe draftet në
            këtë pajisje. Pastro vetë draftet në pajisjet e tjera.
          </Text>
          <Text style={text}>
            Raportet, fotot dhe financat mbeten në historikun e kompanisë me
            identifikuesin e autorit. Kompania pa anëtarë të tjerë mbetet pa
            qasje. Kur ka ekip aktiv, transfero pronësinë te një administrator
            para fshirjes.
          </Text>
          {panel === "delete" ? (
            <>
              <Text style={text}>
                Shkruaj fjalëkalimin aktual dhe fjalën FSHI për të konfirmuar.
              </Text>
              <TextInput
                style={[s.input, { color }]}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Fjalëkalimi aktual"
                placeholder="Fjalëkalimi aktual"
                placeholderTextColor="#8094a5"
                value={password}
                onChangeText={setPassword}
                editable={!busy}
              />
              <TextInput
                style={[s.input, { color }]}
                autoCapitalize="characters"
                autoCorrect={false}
                accessibilityLabel="Shkruaj FSHI"
                placeholder="FSHI"
                placeholderTextColor="#8094a5"
                value={confirm}
                onChangeText={setConfirm}
                editable={!busy}
              />
              {button(
                "Fshi përgjithmonë llogarinë time",
                () =>
                  void run(async (id) => {
                    await closeAccount(id, password);
                    return "Llogaria u fshi.";
                  }),
                true,
                confirm !== "FSHI" || !password,
              )}
              {button("Anulo", () => change(null))}
            </>
          ) : (
            button("Fshi llogarinë", () => change("delete"), true)
          )}
        </View>
        {busy && <ActivityIndicator />}
        {!!message && (
          <Text accessibilityLiveRegion="polite" style={text}>
            {message}
          </Text>
        )}
        {!!error && (
          <Text accessibilityRole="alert" style={{ color: danger }}>
            {error}
          </Text>
        )}
      </FormScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  container: {
    padding: 18,
    gap: 16,
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
  },
  card: { padding: 18, gap: 12, borderRadius: 16 },
  title: { fontWeight: "700", fontSize: 18 },
  text: { fontSize: 15, lineHeight: 22 },
  button: {
    minHeight: 46,
    padding: 12,
    borderRadius: 10,
    justifyContent: "center",
  },
  input: {
    borderColor: "#8199ac",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    minHeight: 46,
  },
});
