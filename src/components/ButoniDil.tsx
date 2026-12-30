import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { dilNgaLlogaria } from "@/data/hyrja";
import { disableNotifications } from "@/data/mobile-account";
import { useSesioni } from "@/auth/sesioni";

export function ButoniDil() {
  const { session } = useSesioni();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    setLoading(true);
    setError(null);

    try {
      if (session)
        await disableNotifications(session.user.id).catch(() => undefined);
      await dilNgaLlogaria();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Dalja dështoi. Provo përsëri.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        disabled={loading}
        onPress={() => void handleSignOut()}
        style={({ pressed }) => [
          styles.button,
          (pressed || loading) && styles.buttonPressed,
        ]}
      >
        <Text style={styles.buttonText}>{loading ? "Po del..." : "Dil"}</Text>
      </Pressable>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "flex-end" },
  button: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "#8f3535",
  },
  buttonPressed: { opacity: 0.7 },
  buttonText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  error: {
    maxWidth: 240,
    marginTop: 6,
    color: "#a33b32",
    fontSize: 12,
    textAlign: "right",
  },
});
