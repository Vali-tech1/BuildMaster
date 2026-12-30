import { useMemo, useState } from "react";
import {
  View,
  Pressable,
  Text,
  StyleSheet,
  useColorScheme,
} from "react-native";
import { portfolio } from "@/utils/portfolio";
import { formatProjectCurrency as eur } from "@/utils/construction-project";
import type { SupabaseProject } from "@/data/supabaseProject.types";

export function Portfolio({ projects }: { projects: SupabaseProject[] }) {
  const [expanded, setExpanded] = useState(false);
  const dark = useColorScheme() === "dark";
  const color = dark ? "#e1ebf5" : "#173350";
  const accent = dark ? "#79c6ef" : "#17639a";
  const warning = dark ? "#ffac92" : "#a33419";
  const totals = useMemo(() => portfolio(projects), [projects]);
  if (!totals.count) return null;
  return (
    <View
      style={[styles.card, { backgroundColor: dark ? "#1b2d40" : "#e6f0fa" }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={styles.row}
      >
        <Text style={[styles.title, { color }]}>Pasqyra financiare</Text>
        <Text style={{ color: accent, fontWeight: "700" }}>
          {expanded ? "Mbyll −" : "Grafikët +"}
        </Text>
      </Pressable>
      <Text style={{ color }}>Buxheti · {eur(totals.budget)}</Text>
      <Text style={{ color }}>
        Shpenzimet me ato në pritje · {eur(totals.spent)}
      </Text>
      {totals.percent !== null && (
        <Text style={{ color }}>
          Janë përdorur {totals.percent}% të buxhetit.
        </Text>
      )}
      <Text
        style={[styles.title, { color: totals.balance < 0 ? warning : color }]}
      >
        {totals.balance < 0 ? "Tejkalim" : "Mbeten"} ·{" "}
        {eur(Math.abs(totals.balance))}
      </Text>
      <Text style={{ color }}>
        {totals.count} projekte me qasje financiare, pa demo · {totals.over} mbi
        buxhet
      </Text>
      {expanded &&
        projects
          .filter((p) => !p.is_demo && p.budget !== null && p.expenses !== null)
          .map((p) => {
            const spent = p.expenses!,
              budget = p.budget!;
            const pct = budget ? Math.round((spent * 100) / budget) : null;
            const tone = spent > budget ? warning : accent;
            return (
              <View key={p.id} style={{ gap: 6, marginTop: 8 }}>
                <Text style={{ color, fontWeight: "600" }}>{p.name}</Text>
                <Text style={{ color: tone }}>
                  {eur(spent)} / {eur(budget)} ·{" "}
                  {pct === null ? "Pa buxhet" : pct + "%"}
                </Text>
                <View style={styles.track}>
                  <View
                    style={{
                      width: `${Math.min(100, pct ?? (spent ? 100 : 0))}%`,
                      height: 8,
                      backgroundColor: tone,
                    }}
                  />
                </View>
                {spent > budget && (
                  <Text style={{ color: tone }}>
                    Mbi buxhet me {eur(spent - budget)}
                  </Text>
                )}
              </View>
            );
          })}
    </View>
  );
}
const styles = StyleSheet.create({
  card: { marginTop: 14, padding: 16, gap: 8, borderRadius: 16 },
  title: { fontSize: 16, fontWeight: "700" },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    minHeight: 40,
  },
  track: {
    height: 8,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#849bb453",
  },
});
