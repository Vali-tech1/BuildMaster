import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type InviteRequest = {
  organizationId: string;
  projectId: string | null;
  email: string | null;
  employeeName: string;
  projectRole:
    "project_manager" | "site_supervisor" | "worker" | "finance" | null;
  invitationType: "email" | "code";
};

function isInviteRequest(value: unknown): value is InviteRequest {
  if (!value || typeof value !== "object") {
    return false;
  }

  const request = value as Record<string, unknown>;

  const projectRoles = [
    "project_manager",
    "site_supervisor",
    "worker",
    "finance",
  ];

  return (
    typeof request.organizationId === "string" &&
    (request.projectId === null || typeof request.projectId === "string") &&
    (request.email === null || typeof request.email === "string") &&
    typeof request.employeeName === "string" &&
    request.employeeName.length <= 100 &&
    (request.projectRole === null ||
      (typeof request.projectRole === "string" &&
        projectRoles.includes(request.projectRole))) &&
    (request.invitationType === "email" || request.invitationType === "code")
  );
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization) {
    return jsonResponse({ error: "Authentication is required." }, 401);
  }

  let input: InviteRequest;
  try {
    const body: unknown = await request.json();
    if (!isInviteRequest(body)) {
      return jsonResponse({ error: "Invitation details are invalid." }, 400);
    }
    input = body;
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey =
    Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

  if (!supabaseUrl || !publishableKey) {
    return jsonResponse(
      {
        error:
          "The invitation function is missing its Supabase URL or public key.",
      },
      500,
    );
  }

  let redirectTo: URL | null = null;
  const serviceRoleKey =
    input.invitationType === "email"
      ? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
      : null;
  if (input.invitationType === "email") {
    const redirectBase = Deno.env.get("APP_AUTH_REDIRECT_URL");
    if (!input.email || !redirectBase || !serviceRoleKey) {
      return jsonResponse(
        {
          error:
            "Email invitations require an email, redirect URL, and server-side service role key.",
        },
        400,
      );
    }
    try {
      redirectTo = new URL(redirectBase);
    } catch {
      return jsonResponse(
        { error: "APP_AUTH_REDIRECT_URL must be an absolute URL." },
        500,
      );
    }
    if (
      redirectTo.protocol !== "projektiim:" &&
      redirectTo.protocol !== "https:"
    ) {
      return jsonResponse(
        { error: "APP_AUTH_REDIRECT_URL must use the app scheme or HTTPS." },
        500,
      );
    }
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(
    authorization.replace(/^Bearer\s+/i, ""),
  );

  if (userError || !userData.user) {
    return jsonResponse({ error: "The user session is invalid." }, 401);
  }

  const { data: invitationCode, error: inviteError } = await userClient.rpc(
    "register_employee",
    {
      p_org: input.organizationId,
      p_project: input.projectId,
      p_name: input.employeeName,
      p_email: input.email,
      p_role: input.projectRole,
    },
  );

  if (inviteError) {
    return jsonResponse({ error: inviteError.message }, 403);
  }

  if (input.invitationType === "code") {
    return jsonResponse({ invitationCode });
  }

  if (!serviceRoleKey || !redirectTo || !input.email) {
    return jsonResponse(
      { error: "Email invitation configuration is incomplete." },
      500,
    );
  }

  redirectTo.searchParams.set("invite_code", invitationCode);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: emailError } = await adminClient.auth.admin.inviteUserByEmail(
    input.email.trim().toLowerCase(),
    {
      redirectTo: redirectTo.toString(),
      data: { full_name: input.employeeName.trim() },
    },
  );

  if (emailError) {
    const { error: cancelError } = await userClient.rpc(
      "cancel_company_invitation",
      { p_code: invitationCode },
    );
    return jsonResponse(
      {
        error: cancelError
          ? `Invitation email could not be sent: ${emailError.message}. The invitation could not be cancelled: ${cancelError.message}`
          : `Invitation email could not be sent: ${emailError.message}`,
      },
      502,
    );
  }

  return jsonResponse({ sent: true });
});
