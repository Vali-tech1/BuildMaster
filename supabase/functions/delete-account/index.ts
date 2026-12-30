import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, code: string) =>
  Response.json({ code }, { status, headers });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply(405, "method");
  const authorization = req.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return reply(401, "auth");
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_ANON_KEY")!;
  const auth = { persistSession: false, autoRefreshToken: false };
  const client = createClient(url, key, {
    auth,
    global: { headers: { Authorization: authorization } },
  });
  const {
    data: { user },
    error,
  } = await client.auth.getUser(authorization.slice(7));
  if (error || !user?.email) return reply(401, "auth");
  const input = await req.json().catch(() => null);
  if (
    input?.confirm !== "FSHI" ||
    typeof input.password !== "string" ||
    !input.password
  )
    return reply(400, "confirm");
  const ready = await client.rpc("can_close_account");
  if (ready.error || ready.data !== true) return reply(409, "transfer");
  // Reauthenticate separately. Never accept a target user ID from the device.
  const verifier = createClient(url, key, { auth });
  const checked = await verifier.auth.signInWithPassword({
    email: user.email,
    password: input.password,
  });
  if (checked.error || checked.data.user.id !== user.id)
    return reply(403, "password");
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth,
  });
  const deleted = await admin.auth.admin.deleteUser(user.id, true);
  if (deleted.error) {
    await verifier.auth.signOut({ scope: "local" });
    return reply(409, "delete");
  }
  return reply(200, "deleted");
});
