import { useEffect, useState } from "react";
import { useSesioni, SesioniProvider } from "@/auth/sesioni";
import { Stack } from "expo-router";
import { KeyboardProvider } from "react-native-keyboard-controller";
import * as Linking from "expo-linking";
import { isAuthCallback } from "@/data/hyrja";
import { prepareNotifications } from "@/data/mobile-account";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

function RootStack() {
  const {
    session,
    authLink,
    setAuthLink,
    loading,
    error,
    passwordRecoveryPending,
    refreshSession,
  } = useSesioni();
  const [authLinkChecked, setAuthLinkChecked] = useState(false);
  const [authLinkError, setAuthLinkError] = useState<string | null>(null);
  useEffect(() => {
    void prepareNotifications().catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    const callback = Linking.createURL("hyrja");
    const inspectLink = (url: string) => {
      if (isAuthCallback(url, callback)) setAuthLink(url);
    };
    const subscription = Linking.addEventListener("url", ({ url }) => {
      inspectLink(url);
    });

    void Linking.getInitialURL()
      .then((url) => {
        if (active && url) inspectLink(url);
      })
      .catch((cause: unknown) => {
        if (active) {
          setAuthLinkError(
            cause instanceof Error
              ? cause.message
              : "Nuk u lexua lidhja e autentikimit.",
          );
        }
      })
      .finally(() => {
        if (active) setAuthLinkChecked(true);
      });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [setAuthLink]);

  if (loading || !authLinkChecked) {
    return (
      <View style={styles.state}>
        <ActivityIndicator color="#355d86" />
        <Text style={styles.stateText}>Po rikthehet sesioni...</Text>
      </View>
    );
  }

  if (authLinkError) {
    return (
      <View style={styles.state}>
        <Text style={styles.errorText}>{authLinkError}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => setAuthLinkError(null)}
          style={styles.retryButton}
        >
          <Text style={styles.retryText}>Vazhdo</Text>
        </Pressable>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.state}>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void refreshSession()}
          style={styles.retryButton}
        >
          <Text style={styles.retryText}>Provo përsëri</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Stack>
      <Stack.Protected
        guard={Boolean(session) && !authLink && !passwordRecoveryPending}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="projects/[section]" />
        <Stack.Screen name="artikull/[id]" />
        <Stack.Screen name="kompania" />
        <Stack.Screen name="llogaria" options={{ title: "Llogaria" }} />
        <Stack.Screen name="draftet" options={{ title: "Pa internet" }} />
      </Stack.Protected>
      <Stack.Protected
        guard={!session || Boolean(authLink) || passwordRecoveryPending}
      >
        <Stack.Screen name="hyrja" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Screen name="privatesia" options={{ title: "Privatësia" }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <KeyboardProvider>
      <SesioniProvider>
        <RootStack />
      </SesioniProvider>
    </KeyboardProvider>
  );
}

const styles = StyleSheet.create({
  state: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#f5f7fa",
  },
  stateText: { marginTop: 12, color: "#475569", textAlign: "center" },
  errorText: { color: "#a33b32", textAlign: "center" },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#355d86",
  },
  retryText: { color: "#ffffff", fontWeight: "700" },
});
