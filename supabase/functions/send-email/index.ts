// Single reusable sender. Contains NO email copy — all content lives in
// ../_shared/email-templates.ts. Sends through the Resend connector gateway.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.58.0";
import { renderEmail, type EmailType } from "../_shared/email-templates.ts";
import {
  canDispatchEmail,
  resolveEmailRecipient,
} from "../_shared/email-access.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Set the EMAIL_FROM secret to your verified sender once your domain is verified in Resend,
// e.g. "Uzair Visa Consultancy <noreply@yourdomain.com>".
// Until then we fall back to Resend's shared test sender, which only delivers
// to the email address that owns the Resend account.
const FROM =
  Deno.env.get("EMAIL_FROM") ?? "Uzair Visa Consultancy <onboarding@resend.dev>";
const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";

const TYPES: EmailType[] = [
  "application_confirmation",
  "application_status",
  "enquiry_confirmation",
  "admin_alert",
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sendViaResend(to: string, subject: string, html: string) {
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!lovableKey || !resendKey) {
    throw new Error("[500]: Email credentials are not configured");
  }
  const res = await fetch(`${GATEWAY_URL}/emails`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": resendKey,
    },
    body: JSON.stringify({ from: FROM, to: [to], subject, html }),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`Resend request failed [${res.status}]`);
    throw new Error(`[${res.status}]: ${text}`);
  }
  return text;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    if (!serviceKey || !supabaseUrl) return json({ error: "Email service is not configured" }, 500);
    const internal = req.headers.get("x-internal-key") === serviceKey;

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });

    // Callers must be either another edge function (internal key) or a signed-in
    // staff/admin user. This keeps the sender from being used as an open relay.
    let callerEmail: string | null = null;
    if (!internal) {
      const authHeader = req.headers.get("Authorization");
      const token = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1];
      if (!token) return json({ error: "Not authenticated" }, 401);
      const { data: { user }, error: authError } = await admin.auth.getUser(token);
      if (authError || !user) return json({ error: "Not authenticated" }, 401);
      callerEmail = user.email ?? null;
      const { data: roles, error: roleError } = await admin
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id);
      if (roleError) return json({ error: "Could not verify access" }, 500);
      const allowed = (roles ?? []).some((r: any) => r.role === "admin" || r.role === "staff");
      if (!allowed) return json({ error: "Not authorised" }, 403);
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Invalid request" }, 400);
    }
    const type = body?.type as EmailType;
    if (!TYPES.includes(type)) return json({ error: "Unknown email type" }, 400);

    const data: Record<string, any> =
      body.data && typeof body.data === "object" && !Array.isArray(body.data)
        ? { ...body.data }
        : {};
    const testMode = !internal && body.test === true;
    if (!canDispatchEmail(type, { internal, testMode })) {
      return json({ error: "This email type can only be sent by its trusted workflow." }, 403);
    }

    let applicationRecipient: string | null = null;
    if (
      !testMode &&
      (type === "application_confirmation" || type === "application_status")
    ) {
      const appId = typeof data.id === "string" ? data.id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(appId)) {
        return json({ error: "A valid application is required" }, 400);
      }
      const { data: app, error: appError } = await admin
        .from("visa_applications")
        .select("id, user_id, full_name, destination_country, visa_type, travel_date, status")
        .eq("id", appId)
        .maybeSingle();
      if (appError) {
        console.error("Application email lookup failed");
        return json({ error: "Could not resolve application recipient" }, 500);
      }
      if (!app) return json({ error: "Application not found" }, 404);

      const { data: account, error: accountError } = await admin.auth.admin.getUserById(app.user_id);
      if (accountError) {
        console.error("Application owner lookup failed");
        return json({ error: "Could not resolve application recipient" }, 500);
      }
      applicationRecipient = account.user?.email ?? null;
      Object.assign(data, app, { status: app.status });
    }

    const to = resolveEmailRecipient(type, {
      internal,
      testMode,
      callerEmail,
      applicationRecipient,
      requestedRecipient: typeof body.to === "string" ? body.to : null,
    });
    if (!to) return json({ error: "No recipient" }, 400);
    if (to.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return json({ error: "Invalid recipient" }, 400);
    }

    const { subject, html } = renderEmail(type, data);
    await sendViaResend(to, subject, html);
    console.log(`Sent ${type}`);
    return json({ ok: true, type, to });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const match = msg.match(/^\[(\d{3})\]:/);
    console.error("send-email failed", match ? `status=${match[1]}` : "unexpected_error");
    return json({ error: msg }, match ? Number(match[1]) : 500);
  }
});
