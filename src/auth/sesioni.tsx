import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { PropsWithChildren } from "react";
import { supabase } from "@/lib/supabase";
import { riktheSesioniIruajtur } from "@/data/hyrja-offline";

type SesioniContextValue = {
  session: Session | null;
  authLink: string | null;
  setAuthLink: (url: string | null) => void;
  loading: boolean;
  error: string | null;
  passwordRecoveryPending: boolean;
  setPasswordRecoveryPending: (pending: boolean) => void;
  refreshSession: () => Promise<void>;
};

const SesioniContext = createContext<SesioniContextValue | null>(null);

export function SesioniProvider({ children }: PropsWithChildren) {
  const [authLink, setCurrentLink] = useState<string | null>(null);
  // Initial URL and the native URL event can arrive during the same exchange.
  const setAuthLink = useCallback((url: string | null) => {
    setCurrentLink((current) => (url === null ? null : (current ?? url)));
  }, []);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [passwordRecoveryPending, setPasswordRecoveryPending] = useState(false);
  const request = useRef({ id: 0 });

  const restore = useCallback(() => {
    const id = ++request.current.id;
    return riktheSesioniIruajtur().then(
      (stored) => {
        if (id !== request.current.id) return;
        setSession(stored);
        setLoading(false);
      },
      (cause: unknown) => {
        if (id !== request.current.id) return;
        setError(
          cause instanceof Error
            ? cause.message
            : "Sesioni nuk u rikthye. Provo përsëri.",
        );
        setLoading(false);
      },
    );
  }, []);

  const refreshSession = useCallback(() => {
    setLoading(true);
    setError(null);
    return restore();
  }, [restore]);

  useEffect(() => {
    const current = request.current;
    let active = true;
    void restore();
    const subscription = supabase?.auth.onAuthStateChange(
      (event, nextSession) => {
        // INITIAL_SESSION can also be null on a failed refresh. Let
        // getSession distinguish that case from a signed-out user.
        if (!active || (event === "INITIAL_SESSION" && !nextSession)) return;
        current.id++;
        setSession(nextSession);
        if (event === "SIGNED_OUT") setPasswordRecoveryPending(false);
        setError(null);
        setLoading(false);
      },
    ).data.subscription;

    return () => {
      active = false;
      current.id++;
      subscription?.unsubscribe();
    };
  }, [restore]);

  const value = useMemo(
    () => ({
      authLink,
      setAuthLink,
      session,
      loading,
      error,
      passwordRecoveryPending,
      setPasswordRecoveryPending,
      refreshSession,
    }),
    [
      authLink,
      session,
      loading,
      error,
      passwordRecoveryPending,
      setAuthLink,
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
