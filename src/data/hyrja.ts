import type { Session } from "@supabase/supabase-js";
import { supabase, supabaseConfigError } from "@/lib/supabase";

function getSupabase() {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? "Supabase nuk është konfiguruar.");
  }

  return supabase;
}

function getAuthLinkParameters(url: string): Record<string, string> {
  const [beforeFragment, fragment = ""] = url.split("#", 2);
  return Object.fromEntries(
    new URLSearchParams(
      [beforeFragment.split("?", 2)[1] ?? "", fragment].join("&"),
    ).entries(),
  );
}

export function isAuthCallback(url: string, expected: string): boolean {
  const target = (value: string) =>
    value.split(/[?#]/, 1)[0].replace(/\/$/, "");
  if (!expected || target(url) !== target(expected)) return false;
  const params = getAuthLinkParameters(url);
  return Boolean(
    params.code ||
    params.access_token ||
    params.token_hash ||
    params.invite_code ||
    params.error ||
    params.error_description,
  );
}

export function getInvitationCodeFromAuthUrl(url: string): string | null {
  return getAuthLinkParameters(url).invite_code ?? null;
}

export class EmailLimitError extends Error {
  constructor() {
    super(
      "Nuk u dërgua email i ri. U arrit kufiri i emaileve për aplikacionin. Kontrollo emailin dhe dosjen Spam për një lidhje të papërdorur ose provo më vonë. Nëse ke llogari, përdor “Hyr”.",
    );
  }
}

function checkEmailLimit(error: {
  status?: number;
  code?: string;
  message: string;
}) {
  if (
    error.code === "over_email_send_rate_limit" ||
    /email rate limit exceeded/i.test(error.message)
  ) {
    throw new EmailLimitError();
  }
  if (error.status === 429)
    throw new Error("Shumë kërkesa. Prit pak para se të provosh përsëri.");
}

export class ExistingAccountError extends Error {
  constructor() {
    super(
      "Ky email është përdorur më parë. Regjistrimi nuk e ndryshon fjalëkalimin. Hyr me fjalëkalimin ekzistues ose zgjidh “Rikthe fjalëkalimin me email”.",
    );
  }
}

export async function krijoLlogari(
  email: string,
  password: string,
  emailRedirectTo: string,
  fullName: string,
): Promise<Session | null> {
  const { data, error } = await getSupabase().auth.signUp({
    email,
    password,
    options: { emailRedirectTo, data: { full_name: fullName.trim() } },
  });

  if (
    error?.message === "User already registered" ||
    error?.code === "user_already_exists" ||
    error?.code === "email_exists" ||
    (!error && !data.session && data.user?.identities?.length === 0)
  ) {
    throw new ExistingAccountError();
  }
  if (error) {
    checkEmailLimit(error);
    throw new Error(`Llogaria nuk u krijua: ${error.message}`);
  }

  return data.session;
}

export async function dergoLidhjenPerRikthim(
  email: string,
  redirectTo: string,
): Promise<void> {
  const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
    redirectTo,
  });

  if (error) {
    checkEmailLimit(error);
    throw new Error(
      `Lidhja për rikthimin e fjalëkalimit nuk u dërgua: ${error.message}`,
    );
  }
}

export async function ndryshoFjalekalimin(password: string): Promise<void> {
  const { error } = await getSupabase().auth.updateUser({ password });

  if (error) {
    if (error.code === "same_password")
      throw new Error("Ky është fjalëkalimi aktual. Zgjidh një tjetër.");
    throw new Error(`Fjalëkalimi nuk u ndryshua: ${error.message}`);
  }
}

export async function trajtoLidhjenAuth(
  url: string,
): Promise<"recovery" | "other" | null> {
  const parameters = getAuthLinkParameters(url);
  const authError =
    parameters.error_description ?? parameters.error ?? parameters.msg;

  if (authError) {
    if (parameters.error_code === "otp_expired") {
      throw new Error(
        "Lidhja ka skaduar ose është përdorur. Zgjidh “Rikthe fjalëkalimin me email” për një lidhje të re.",
      );
    }
    throw new Error(authError);
  }

  const type = parameters.type;
  const recovery = type === "recovery";
  const client = getSupabase();

  if (parameters.code) {
    const { error } = await client.auth.exchangeCodeForSession(parameters.code);
    if (error) {
      throw new Error(`Lidhja e hyrjes nuk u verifikua: ${error.message}`);
    }
    return recovery ? "recovery" : "other";
  }

  if (parameters.access_token && parameters.refresh_token) {
    const { error } = await client.auth.setSession({
      access_token: parameters.access_token,
      refresh_token: parameters.refresh_token,
    });
    if (error) {
      throw new Error(`Sesioni i lidhjes nuk u krijua: ${error.message}`);
    }
    return recovery ? "recovery" : "other";
  }

  if (parameters.token_hash && type === "recovery") {
    const { error } = await client.auth.verifyOtp({
      token_hash: parameters.token_hash,
      type: "recovery",
    });
    if (error) {
      throw new Error(`Lidhja e rikthimit nuk u verifikua: ${error.message}`);
    }
    return "recovery";
  }

  if (parameters.token_hash && (type === "signup" || type === "email")) {
    const { error } = await client.auth.verifyOtp({
      token_hash: parameters.token_hash,
      type,
    });
    if (error) {
      throw new Error(`Emaili nuk u verifikua: ${error.message}`);
    }
    return "other";
  }

  if (parameters.token_hash && type === "invite") {
    const { error } = await client.auth.verifyOtp({
      token_hash: parameters.token_hash,
      type: "invite",
    });
    if (error) {
      throw new Error(`Ftesa nuk u verifikua: ${error.message}`);
    }
    return "other";
  }

  return null;
}

export async function hyNeLlogari(
  email: string,
  password: string,
): Promise<Session> {
  const { data, error } = await getSupabase().auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    if (
      error.code === "invalid_credentials" ||
      /^invalid login credentials$/i.test(error.message)
    ) {
      throw new Error(
        "Emaili ose fjalëkalimi është i pasaktë. Kontrollo emailin ose zgjidh “Rikthe fjalëkalimin me email” për ta ndryshuar.",
      );
    }
    if (
      error.code === "email_not_confirmed" ||
      /^email not confirmed$/i.test(error.message)
    ) {
      throw new Error(
        "Konfirmo emailin përpara hyrjes. Kontrollo edhe dosjen Spam.",
      );
    }
    throw new Error(`Hyrja dështoi: ${error.message}`);
  }

  return data.session;
}

export async function dilNgaLlogaria(): Promise<void> {
  const { error } = await getSupabase().auth.signOut({ scope: "local" });

  if (error) {
    throw new Error(`Dalja dështoi: ${error.message}`);
  }
}

export async function merrSesioniAktual(): Promise<Session | null> {
  const { data, error } = await getSupabase().auth.getSession();

  if (error) {
    throw new Error(`Sesioni nuk u rikthye: ${error.message}`);
  }

  return data.session;
}
