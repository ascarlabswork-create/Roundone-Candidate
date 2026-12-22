import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { exitSurveyEmail, isAllowedSurveyOrigin, sanitizeExitSurveyAnswers, type ExitSurveyApp } from "./survey.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/** Deletion must finish soon after prepare, and survey links stay open for 30 days. */
const SEND_WINDOW_MS = 60 * 60 * 1000;
const SURVEY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const DEFAULT_ORIGIN: Record<ExitSurveyApp, string> = {
  candidate: "https://jobround.ai",
  interviewer: "https://experts.jobround.ai",
};

const SURVEY_PATH: Record<ExitSurveyApp, string> = {
  candidate: "/candidate/exit-survey",
  interviewer: "/interviewer/exit-survey",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readApp(value: unknown): ExitSurveyApp | null {
  return value === "candidate" || value === "interviewer" ? value : null;
}

function randomSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readSecret(value: unknown) {
  return typeof value === "string" && value.length >= 20 && value.length <= 200 ? value : null;
}

/** True once the persona (or the whole login) for this app no longer exists. */
async function personaDeleted(admin: SupabaseClient, app: ExitSurveyApp, userId: string) {
  const { data: authUser } = await admin.auth.admin.getUserById(userId);
  if (!authUser?.user) return true;
  if (app === "candidate") {
    const { data } = await admin.from("candidate_profiles").select("id").eq("profile_id", userId).maybeSingle();
    return !data;
  }
  const { data: interviewer } = await admin
    .from("interviewer_profiles")
    .select("id")
    .eq("profile_id", userId)
    .maybeSingle();
  if (!interviewer) return true;
  const { data: profile } = await admin.from("profiles").select("is_active").eq("id", userId).maybeSingle();
  return !profile || profile.is_active === false;
}

async function sendWithResend(to: string, subject: string, html: string) {
  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  if (!apiKey) throw new Error("resend_unconfigured");
  const from = Deno.env.get("AUTH_EMAIL_FROM") ?? "jobround.ai <support@jobround.ai>";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  if (!response.ok) throw new Error(`resend_http_${response.status}`);
}

async function prepare(req: Request, body: Record<string, unknown>, admin: SupabaseClient) {
  const app = readApp(body.app);
  if (!app) return json(400, { error: "invalid_app" });
  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization.toLowerCase().startsWith("bearer ")) return json(401, { error: "not_authenticated" });
  const { data, error } = await admin.auth.getUser(authorization.slice(7));
  const user = data?.user;
  if (error || !user?.email) return json(401, { error: "not_authenticated" });

  // Rows from deletions that never completed still hold an email address; drop them.
  await admin
    .from("account_exit_surveys")
    .delete()
    .is("sent_at", null)
    .or(`user_id.eq.${user.id},created_at.lt.${new Date(Date.now() - SEND_WINDOW_MS).toISOString()}`);

  const sendKey = randomSecret();
  const origin = typeof body.origin === "string" && isAllowedSurveyOrigin(body.origin) ? body.origin : null;
  const { data: row, error: insertError } = await admin
    .from("account_exit_surveys")
    .insert({
      app,
      user_id: user.id,
      email: user.email,
      send_key_hash: await sha256(sendKey),
      survey_origin: origin,
    })
    .select("id")
    .single();
  if (insertError || !row) {
    console.log(JSON.stringify({ event: "exit_survey_prepare_failed", message: insertError?.message ?? null }));
    return json(500, { error: "prepare_failed" });
  }
  return json(200, { invite_id: row.id, send_key: sendKey });
}

async function send(body: Record<string, unknown>, admin: SupabaseClient) {
  const inviteId = typeof body.invite_id === "string" ? body.invite_id : "";
  const sendKey = readSecret(body.send_key);
  if (!inviteId || !sendKey) return json(400, { error: "invalid_body" });

  const { data: row } = await admin
    .from("account_exit_surveys")
    .select("id, app, user_id, email, send_key_hash, survey_origin, created_at, sent_at")
    .eq("id", inviteId)
    .maybeSingle();
  if (!row || row.send_key_hash !== (await sha256(sendKey))) return json(404, { error: "not_found" });
  if (row.sent_at) return json(200, { sent: true });
  if (Date.now() - new Date(row.created_at).getTime() > SEND_WINDOW_MS) return json(410, { error: "expired" });

  const app = readApp(row.app);
  if (!app || !row.user_id || !row.email) return json(404, { error: "not_found" });
  if (!(await personaDeleted(admin, app, row.user_id))) return json(409, { error: "account_not_deleted" });

  const token = randomSecret();
  const origin =
    typeof row.survey_origin === "string" && isAllowedSurveyOrigin(row.survey_origin)
      ? row.survey_origin
      : DEFAULT_ORIGIN[app];
  const surveyUrl = `${origin}${SURVEY_PATH[app]}?token=${encodeURIComponent(token)}`;
  const message = exitSurveyEmail(app, surveyUrl, origin);

  try {
    await sendWithResend(row.email, message.subject, message.html);
  } catch (error) {
    console.log(JSON.stringify({
      event: "exit_survey_email_failed",
      app,
      message: error instanceof Error ? error.message : "send_failed",
    }));
    return json(502, { error: "email_failed" });
  }

  await admin
    .from("account_exit_surveys")
    .update({
      token_hash: await sha256(token),
      sent_at: new Date().toISOString(),
      email: null,
      user_id: null,
    })
    .eq("id", row.id);
  console.log(JSON.stringify({ event: "exit_survey_sent", app }));
  return json(200, { sent: true });
}

async function findByToken(body: Record<string, unknown>, admin: SupabaseClient) {
  const token = readSecret(body.token);
  if (!token) return null;
  const { data } = await admin
    .from("account_exit_surveys")
    .select("id, app, sent_at, submitted_at")
    .eq("token_hash", await sha256(token))
    .maybeSingle();
  return data;
}

async function load(body: Record<string, unknown>, admin: SupabaseClient) {
  const row = await findByToken(body, admin);
  if (!row?.sent_at) return json(404, { error: "not_found" });
  const expired = Date.now() - new Date(row.sent_at).getTime() > SURVEY_WINDOW_MS;
  return json(200, { app: row.app, submitted: Boolean(row.submitted_at), expired });
}

async function submit(body: Record<string, unknown>, admin: SupabaseClient) {
  const row = await findByToken(body, admin);
  const app = readApp(row?.app);
  if (!row?.sent_at || !app) return json(404, { error: "not_found" });
  if (row.submitted_at) return json(409, { error: "already_submitted" });
  if (Date.now() - new Date(row.sent_at).getTime() > SURVEY_WINDOW_MS) return json(410, { error: "expired" });
  const answers = sanitizeExitSurveyAnswers(app, body.answers);
  if (!answers) return json(400, { error: "invalid_answers" });
  const { error } = await admin
    .from("account_exit_surveys")
    .update({ answers, submitted_at: new Date().toISOString() })
    .eq("id", row.id)
    .is("submitted_at", null);
  if (error) return json(500, { error: "submit_failed" });
  return json(200, { submitted: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) return json(503, { error: "unconfigured" });
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown>;
  try {
    const parsed = asRecord(await req.json());
    if (!parsed) throw new Error("invalid_body");
    body = parsed;
  } catch {
    return json(400, { error: "invalid_body" });
  }

  switch (body.action) {
    case "prepare":
      return prepare(req, body, admin);
    case "send":
      return send(body, admin);
    case "load":
      return load(body, admin);
    case "submit":
      return submit(body, admin);
    default:
      return json(400, { error: "invalid_action" });
  }
});
