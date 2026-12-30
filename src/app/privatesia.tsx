import { ScrollView, Text, useColorScheme, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

const sections = [
  [
    "Llogaria dhe kompania",
    "BuildMaster përdor emrin dhe emailin për hyrje, ftesa dhe identifikimin e autorit të punës. Administratorët menaxhojnë listën e anëtarëve dhe rolet. Anëtarët e projektit mund të shohin emrat e kolegëve në aktivitetet e lejuara.",
  ],
  [
    "Raportet dhe fotografitë",
    "Raportet ruhen në Supabase me datën, autorin, përshkrimin, problemet dhe progresin. Fotot e zgjedhura nga galeria ose kamera ruhen në hapësirë private dhe hapen me lidhje të përkohshme. Shmang fytyrat, targat dhe dokumentet e panevojshme. Raportet shihen nga ekipi i caktuar për punimet dhe administratorët.",
  ],
  [
    "Vendndodhja",
    "Vetëm për projektet ku administratori e kërkon, mund të zgjedhësh të shtosh pikën aktuale. Koordinatat dhe saktësia e raportuar ruhen me dërgimin e raportit. Vetëm ti si autor dhe administratorët e kompanisë mund t’i shihni. Kur hap hartën, koordinatat i dërgohen Google Maps. Nuk ka gjurmim në sfond. Mund ta heqësh lejen në cilësime. Pa pikën, raporti për atë projekt nuk dërgohet.",
  ],
  [
    "Shpenzimet",
    "Shuma, furnizuesi, arsyeja, fatura dhe vendimi i shqyrtimit ruhen për kontabilitetin e projektit. Administratorët, menaxheri dhe financa kanë qasje. Kryepunëtori ka qasje te shpenzimet që ka paraqitur vetë.",
  ],
  [
    "Ruajtja dhe kërkesat",
    "Sesioni ruhet në pajisje. Te Llogaria mund të fshish llogarinë pas konfirmimit të fjalëkalimit. Nëse je themelues me ekip aktiv, transfero së pari pronësinë. Profili, anëtarësitë dhe pikat e tua GPS hiqen. Raportet, fotot dhe historiku financiar me identifikuesin e autorit mbeten për kompaninë. Për korrigjimin ose fshirjen e përmbajtjes brenda tyre kontakto administratorin gjatë provës.",
  ],
  [
    "Draftet, eksportet dhe njoftimet",
    "Lista e projekteve të fundit dhe draftet me fotot e zgjedhura ruhen të enkriptuara në telefon, edhe pas daljes. Pastroji te Llogaria në secilën pajisje. PDF-ja mund të përmbajë emra dhe përshkrime pune. Kopjet që ndan nuk kontrollohen nga aplikacioni. Me lejen tënde, identifikuesi i njoftimeve të telefonit regjistrohet në server për dërgim përmes Expo dhe shërbimit të platformës. Mund ta çaktivizosh te Llogaria.",
  ],
];
export default function Privacy() {
  const dark = useColorScheme() === "dark";
  const color = dark ? "#f3f6fa" : "#172b42";
  const router = useRouter();
  return (
    <SafeAreaView
      edges={["bottom"]}
      style={{ flex: 1, backgroundColor: dark ? "#101a24" : "#f5f7fa" }}
    >
      <Stack.Screen options={{ title: "Privatësia" }} />
      <ScrollView
        contentContainerStyle={{
          padding: 22,
          gap: 20,
          maxWidth: 720,
          alignSelf: "center",
        }}
      >
        <Text style={{ color, fontSize: 26, fontWeight: "700" }}>
          BuildMaster · Privatësia
        </Text>
        <Text style={{ color }}>Versioni për provë · 30 dhjetor 2026</Text>
        {sections.map(([heading, body]) => (
          <View key={heading} style={{ gap: 6 }}>
            <Text
              accessibilityRole="header"
              style={{ color, fontSize: 18, fontWeight: "700" }}
            >
              {heading}
            </Text>
            <Text style={{ color, lineHeight: 23, fontSize: 15 }}>{body}</Text>
          </View>
        ))}
        <Text
          accessibilityRole="link"
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/")
          }
          style={{ color, fontWeight: "700", paddingVertical: 10 }}
        >
          Kthehu në aplikacion
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
