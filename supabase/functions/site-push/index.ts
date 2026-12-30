import { createClient } from "npm:@supabase/supabase-js@2";

// Called by the INSERT webhook on push_events. Do not trust a supplied recipient or message.
Deno.serve(async (req) => {
  const secret = Deno.env.get("SITE_PUSH_SECRET");
  if (
    req.method !== "POST" ||
    !secret ||
    req.headers.get("x-site-secret") !== secret
  )
    return new Response("Denied", { status: 403 });
  const event = await req.json().catch(() => null);
  if (
    event?.type !== "INSERT" ||
    event.schema !== "public" ||
    event.table !== "push_events" ||
    typeof event.record?.id !== "string"
  )
    return new Response("Invalid event", { status: 400 });
  const server = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const { data, error } = await server.rpc("claim_push_event", {
    p_event: event.record.id,
  });
  if (error) return new Response("Lookup failed", { status: 500 });
  const devices = data as { device: string; event_kind: string }[];
  const access = Deno.env.get("EXPO_ACCESS_TOKEN");
  let accepted = 0;
  for (let i = 0; i < devices.length; i += 100) {
    const batch = devices.slice(i, i + 100);
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(access ? { Authorization: "Bearer " + access } : {}),
      },
      body: JSON.stringify(
        batch.map((row) => ({
          to: row.device,
          title: "BuildMaster",
          sound: "default",
          channelId: "site",
          body:
            row.event_kind === "report"
              ? "U shtua një raport i ri ditor."
              : "Një shpenzim i ri pret shqyrtim.",
        })),
      ),
    });
    if (!response.ok)
      return new Response("Push delivery failed", { status: 502 });
    const tickets = (await response.json()).data;
    if (!Array.isArray(tickets))
      return new Response("Invalid response", { status: 502 });
    accepted += tickets.filter((t) => t.status === "ok").length;
  }
  return Response.json(
    { accepted, total: devices.length },
    { status: accepted === devices.length ? 200 : 502 },
  );
});
