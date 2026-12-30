import { useEffect, useState } from "react";
import {
  Text,
  Pressable,
  ScrollView,
  useColorScheme,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSesioni } from "@/auth/sesioni";
import { DailyReportsPanel } from "@/components/DailyReportsPanel";
import { rememberedSites, type OfflineSite } from "@/data/offline";

export default function Drafts() {
  const user = useSesioni().session?.user.id;
  const [sites, setSites] = useState<OfflineSite[]>();
  const [selected, setSelected] = useState<OfflineSite>();
  const [error, setError] = useState(false);
  const dark = useColorScheme() === "dark";
  const color = dark ? "#edf4fa" : "#162e48";
  useEffect(() => {
    let active = true;
    if (user)
      void rememberedSites(user).then(
        (s) => {
          if (active) setSites(s);
        },
        () => {
          if (active) setError(true);
        },
      );
    return () => {
      active = false;
    };
  }, [user]);
  return (
    <SafeAreaView
      edges={["bottom"]}
      style={{ flex: 1, backgroundColor: dark ? "#101923" : "#f5f8fb" }}
    >
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          gap: 14,
          width: "100%",
          maxWidth: 760,
          alignSelf: "center",
        }}
      >
        <Text style={{ fontSize: 22, fontWeight: "700", color }}>
          Draftet e kantierit
        </Text>
        <Text style={{ color, lineHeight: 21 }}>
          Projektet e kompanisë së fundit të sinkronizuar. Për dërgim kthehu te
          Projektet kur të kesh internet dhe hap raportin e ri në projektin
          përkatës.
        </Text>
        {error ? (
          <Text style={{ color }}>
            Lista lokale nuk u lexua. Rifresko projektet kur të kesh lidhje.
          </Text>
        ) : !sites ? (
          <ActivityIndicator />
        ) : !sites.length ? (
          <Text style={{ color }}>
            Hap projektet me internet të paktën një herë. Duhet të kesh rol për
            raportim.
          </Text>
        ) : null}
        {sites?.map((site) => (
          <Pressable
            key={site.id}
            accessibilityRole="button"
            accessibilityState={{ selected: site.id === selected?.id }}
            style={{
              padding: 14,
              borderRadius: 12,
              backgroundColor: selected?.id === site.id ? "#15765f" : "#315b84",
            }}
            onPress={() => setSelected(site)}
          >
            <Text style={{ color: "white", fontWeight: "600" }}>
              {site.name}
            </Text>
          </Pressable>
        ))}
        {selected && (
          <DailyReportsPanel
            key={selected.id}
            projectId={selected.id}
            projectName={selected.name}
            requireLocation={selected.require_report_location}
            offlineOnly
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
