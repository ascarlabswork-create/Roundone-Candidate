import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { extractJobFromHtml, extractJobFromManual, groundAnalysis, UNREADABLE_JOB_MESSAGE, type ExtractedJob } from "./extract.ts";
import { JobFetchError, fetchPublicJobPage } from "./fetchPage.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

async function requireCandidate(req: Request) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const authorization = req.headers.get("Authorization") ?? "";
  if (!supabaseUrl || !anonKey || !authorization.toLowerCase().startsWith("bearer ")) {
    return json(401, { error: "not_authenticated" });
  }
  const headers = { Authorization: authorization, apikey: anonKey };
  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, { headers });
  if (!userResponse.ok) return json(401, { error: "not_authenticated" });
  const user = asRecord(await userResponse.json());
  const userId = typeof user?.id === "string" ? user.id : "";
  if (!userId) return json(401, { error: "not_authenticated" });
  const candidateResponse = await fetch(
    `${supabaseUrl}/rest/v1/candidate_profiles?profile_id=eq.${encodeURIComponent(userId)}&select=id`,
    { headers: { ...headers, Accept: "application/json" } },
  );
  if (!candidateResponse.ok) return json(403, { error: "not_a_candidate" });
  const candidates = await candidateResponse.json();
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return json(403, { error: "not_a_candidate" });
  }
  return null;
}

async function maybeGround(job: ExtractedJob, sourceText: string) {
  if (job.company_name && job.job_title && job.skills.length > 0) return job;
  const apiKey = Deno.env.get("MATCHING_AI_API_KEY") ?? "";
  const model = Deno.env.get("MATCHING_AI_MODEL") ?? "gpt-4o-mini";
  const baseUrl = (Deno.env.get("MATCHING_AI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/$/, "");
  if (!apiKey || !sourceText.trim()) return job;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: [
              "Extract only facts present in the job text.",
              "Do not invent companies, skills, technologies, certifications, or years of experience.",
              "Return JSON with company_name, job_title, job_id, description, skills.",
              "skills must be explicit requirements copied from the text.",
              "Do not add soft skills such as communication or team player.",
            ].join(" "),
          },
          { role: "user", content: sourceText.slice(0, 12000) },
        ],
      }),
    });
    if (!response.ok) return job;
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    const parsed = typeof content === "string" ? JSON.parse(content) : content;
    const row = asRecord(parsed);
    if (!row) return job;
    return groundAnalysis(job, row, sourceText);
  } catch {
    return job;
  } finally {
    clearTimeout(timer);
  }
}

const MAX_INFERRED_SKILLS = 10;

const GENERIC_TRAIT =
  /^(?:(?:effective |strong |good |excellent |written |verbal |cross[- ]functional |team )?(?:communication|collaboration|teamwork|team ?work|team player|coordination|documentation|problem[- ]solving|critical thinking|analytical (?:skills|thinking)|attention to detail|time management|multitasking|multi-tasking|organi[sz]ation(?:al skills)?|adaptability|flexibility|interpersonal skills|self[- ]motivated|work ethic|ownership|accountability|creativity|learning|quick learner|positive attitude|coordination skills)(?: skills)?)$/i;

function normalizeForMatch(value: string) {
  return value.toLowerCase().replace(/[“”"'‘’`]/g, "").replace(/\s+/g, " ").trim();
}

/** AI reads the JD in detail and infers interview skills, each backed by a quote from the posting. */
async function inferSkills(jobTitle: string, description: string) {
  const apiKey = Deno.env.get("MATCHING_AI_API_KEY") ?? "";
  const model = Deno.env.get("MATCHING_AI_MODEL") ?? "gpt-4o-mini";
  const baseUrl = (Deno.env.get("MATCHING_AI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/$/, "");
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: [
              "You are a senior recruiter preparing a mock interview for this job.",
              "Read the job title and every responsibility and requirement in the description carefully.",
              "Identify the 6-10 skills an interviewer would actually test for this role:",
              "tools and technologies, methods, domain knowledge, and core professional abilities that the duties clearly require.",
              "Infer skills from duties even when they are not named, e.g. 'reconcile vendor payments' implies Reconciliation and Accounts Payable;",
              "'build dashboards for leadership' implies Data Visualization.",
              "Use short standard skill names (1-4 words, Title Case) like 'Vendor Management', 'SQL', 'Financial Reporting'.",
              "Be specific: name the concrete technology, method, or domain the duties point to (e.g. 'Android Development', 'Manual Testing', 'REST APIs')",
              "rather than broad labels like 'App Development' or 'Technical Skills'.",
              "Order by importance for the interview.",
              "Never output degrees, years of experience, company names, locations, salary, benefits, or personality traits like 'hard working'.",
              "Never output generic work habits that apply to every job: Communication, Collaboration, Teamwork, Coordination,",
              "Documentation, Problem Solving, Critical Thinking, Attention to Detail, Time Management, Multitasking, Adaptability, Leadership qualities.",
              "For each skill give evidence: an exact quote of at most 15 words copied from the job title or description that implies it.",
              'Return JSON: {"skills":[{"skill":"...","evidence":"..."}]}',
            ].join(" "),
          },
          {
            role: "user",
            content: JSON.stringify({ job_title: jobTitle, description: description.slice(0, 12000) }),
          },
        ],
      }),
    });
    if (!response.ok) return null;
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    const parsed = asRecord(typeof content === "string" ? JSON.parse(content) : content);
    const rows = Array.isArray(parsed?.skills) ? parsed.skills : [];
    const source = normalizeForMatch(`${jobTitle}\n${description}`);
    const seen = new Set<string>();
    const skills: Array<{ skill: string; evidence: string }> = [];
    for (const item of rows) {
      const row = asRecord(item);
      const skill = typeof row?.skill === "string" ? row.skill.replace(/\s+/g, " ").trim() : "";
      const evidence = typeof row?.evidence === "string" ? row.evidence.replace(/\s+/g, " ").trim() : "";
      if (skill.length < 2 || skill.length > 40 || skill.split(" ").length > 4) continue;
      if (/\b(?:degree|bachelor|master|years?|salary|benefits?)\b/i.test(skill)) continue;
      if (GENERIC_TRAIT.test(skill)) continue;
      const quote = normalizeForMatch(evidence.replace(/^[.…\s]+|[.…\s]+$/g, ""));
      if (quote.length < 3 || !source.includes(quote)) continue;
      const key = skill.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      skills.push({ skill, evidence: evidence.slice(0, 160) });
      if (skills.length >= MAX_INFERRED_SKILLS) break;
    }
    return skills;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function publicJob(job: ExtractedJob) {
  return {
    company_name: job.company_name,
    job_title: job.job_title,
    job_id: job.job_id,
    description: job.description,
    skills: job.skills,
    source_url: job.source_url,
    source_type: job.source_type,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const authError = await requireCandidate(req);
  if (authError) return authError;

  let body: Record<string, unknown>;
  try {
    const parsed = asRecord(await req.json());
    if (!parsed) throw new Error("invalid");
    body = parsed;
  } catch {
    return json(400, { error: "invalid_body" });
  }

  const mode = typeof body.mode === "string" ? body.mode : "url";
  const jobId = typeof body.job_id === "string" ? body.job_id.trim().slice(0, 80) : "";

  if (mode === "infer_skills") {
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const jobTitle = typeof body.job_title === "string" ? body.job_title.trim().slice(0, 200) : "";
    if (description.length < 20 && !jobTitle) {
      return json(400, { error: "invalid_body", message: "Add a job title or description first." });
    }
    const skills = await inferSkills(jobTitle, description);
    if (!skills) return json(503, { error: "ai_unavailable", skills: [] });
    return json(200, { skills, source: "ai" });
  }

  if (mode === "manual") {
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (description.length < 20) {
      return json(400, { error: "invalid_body", message: "Paste a job description to continue." });
    }
    const extracted = extractJobFromManual(description, jobId || null);
    const grounded = await maybeGround(extracted, description);
    return json(200, publicJob(grounded));
  }

  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  if (!rawUrl) return json(400, { error: "invalid_url", message: "Enter a public job URL." });

  try {
    const page = await fetchPublicJobPage(rawUrl);
    const extracted = extractJobFromHtml(page.html, page.url, jobId || null);
    const grounded = await maybeGround(extracted, extracted.description ?? "");
    return json(200, publicJob({ ...grounded, source_url: page.url, source_type: "url" }));
  } catch (error) {
    if (error instanceof JobFetchError && (error.reason === "invalid_url" || error.reason === "unsupported_url")) {
      return json(400, {
        error: error.reason,
        message: error.reason === "invalid_url" ? "Enter a valid public http(s) job URL." : "That URL cannot be used.",
      });
    }
    return json(422, { error: "unreadable", message: UNREADABLE_JOB_MESSAGE });
  }
});
