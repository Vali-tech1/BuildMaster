import { useEffect, useState } from "react";
import { useSesioni, SesioniProvider } from "@/auth/sesioni";
import { Stack } from "expo-router";
import * as Linking from "expo-linking";
import {
  eshteLidhjeRikthimi,
  getInvitationCodeFromAuthUrl,
} from "@/data/hyrja";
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
    setPasswordRecoveryPending,
    invitationAcceptancePending,
    setInvitationAcceptancePending,
    refreshSession,
  } = useSesioni();
  const [authLinkChecked, setAuthLinkChecked] = useState(false);
  const [authLinkError, setAuthLinkError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const inspectLink = (url: string) => {
      if (
        !/[?#&](code|access_token|token_hash|invite_code|error_description)=/.test(
          url,
        )
      )
        return;
      setAuthLink(url);
      if (eshteLidhjeRikthimi(url)) {
        setPasswordRecoveryPending(true);
      }
      if (getInvitationCodeFromAuthUrl(url)) {
        setInvitationAcceptancePending(true);
      }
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
  }, [setAuthLink, setInvitationAcceptancePending, setPasswordRecoveryPending]);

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
        guard={
          Boolean(session) &&
          !authLink &&
          !passwordRecoveryPending &&
          !invitationAcceptancePending
        }
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="projects/[section]" />
        <Stack.Screen name="artikull/[id]" />
        <Stack.Screen name="kompania" />
      </Stack.Protected>
      <Stack.Protected
        guard={
          !session ||
          Boolean(authLink) ||
          passwordRecoveryPending ||
          invitationAcceptancePending
        }
      >
        <Stack.Screen name="hyrja" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Screen name="privatesia" options={{ title: "Privatësia" }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SesioniProvider>
      <RootStack />
    </SesioniProvider>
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
