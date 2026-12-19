import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { PropsWithChildren } from "react";
import { supabase, supabaseConfigError } from "@/lib/supabase";
import { riktheSesioniIruajtur } from "@/data/hyrja-offline";

type SesioniContextValue = {
  session: Session | null;
  authLink: string | null;
  setAuthLink: (url: string | null) => void;
  loading: boolean;
  error: string | null;
  passwordRecoveryPending: boolean;
  setPasswordRecoveryPending: (pending: boolean) => void;
  invitationAcceptancePending: boolean;
  setInvitationAcceptancePending: (pending: boolean) => void;
  refreshSession: () => Promise<void>;
};

const SesioniContext = createContext<SesioniContextValue | null>(null);

export function SesioniProvider({ children }: PropsWithChildren) {
  const [authLink, setAuthLink] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [passwordRecoveryPending, setPasswordRecoveryPending] = useState(false);
  const [invitationAcceptancePending, setInvitationAcceptancePending] =
    useState(false);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      setSession(await riktheSesioniIruajtur());
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Sesioni nuk u rikthye. Provo përsëri.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let receivedAuthEvent = false;
    const subscription = supabase?.auth.onAuthStateChange(
      (_event, nextSession) => {
        receivedAuthEvent = true;
        if (active) {
          setSession(nextSession);
          if (_event === "SIGNED_OUT") {
            setPasswordRecoveryPending(false);
            setInvitationAcceptancePending(false);
          }
          setError(null);
          setLoading(false);
        }
      },
    ).data.subscription;

    void riktheSesioniIruajtur()
      .then((storedSession) => {
        if (active && !receivedAuthEvent) {
          setSession(storedSession);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : (supabaseConfigError ?? "Sesioni nuk u rikthye."),
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  const value = useMemo(
    () => ({
      authLink,
      setAuthLink,
      session,
      loading,
      error,
      passwordRecoveryPending,
      setPasswordRecoveryPending,
      invitationAcceptancePending,
      setInvitationAcceptancePending,
      refreshSession,
    }),
    [
      authLink,
      session,
      loading,
      error,
      passwordRecoveryPending,
      invitationAcceptancePending,
      refreshSession,
    ],
  );

  return (
    <SesioniContext.Provider value={value}>{children}</SesioniContext.Provider>
  );
}

export function useSesioni(): SesioniContextValue {
  const context = useContext(SesioniContext);

  if (!context) {
    throw new Error("useSesioni duhet të përdoret brenda SesioniProvider.");
  }

  return context;
}
