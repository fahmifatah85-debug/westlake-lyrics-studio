import { buildLyricsPrompt, buildRefinePrompt } from "./promptBuilder.js";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
function apiError(status, code, message) {
  return json({ success: false, error: { code, message } }, status);
}
function validateGenerate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Request body must be a JSON object." };
  const fields = {
    theme: { max: 200, required: true, min: 2 },
    genre: { max: 50, fallback: "pop" },
    mood: { max: 50, fallback: "uplifting" },
    language: { max: 30, fallback: "English" },
    keywords: { max: 300, fallback: "" },
    styleCue: { max: 1400, fallback: "" },
    projectIdentity: { max: 40, fallback: "Westlake Avenue" },
    scene: { max: 500, fallback: "" },
    props: { max: 300, fallback: "" },
    narrative: { max: 500, fallback: "" },
    syllablePattern: { max: 120, fallback: "" },
    stressPattern: { max: 160, fallback: "" },
    rhymePlan: { max: 180, fallback: "" },
    phonetics: { max: 220, fallback: "" },
    vocalArchitecture: { max: 20, fallback: "single" },
    vocalRoles: { max: 500, fallback: "" },
    blacklist: { max: 500, fallback: "shadows, echo, ashes, shattered, silence, ghost, drowning, chains, bleed, scar, whisper, void" },
    structure: { max: 200, fallback: "Verse-Chorus-Verse-Chorus-Bridge-Chorus" }
  };
  const value = {};
  for (const [key, rule] of Object.entries(fields)) {
    const raw = body[key] === undefined ? rule.fallback : body[key];
    if (raw === undefined && rule.required) return { error: `${key} is required.` };
    if (raw === undefined) continue;
    if (typeof raw !== "string") return { error: `${key} must be a string.` };
    const clean = raw.trim();
    if (rule.required && clean.length < rule.min) return { error: `${key} must be at least ${rule.min} characters.` };
    if (clean.length > rule.max) return { error: `${key} must be no more than ${rule.max} characters.` };
    value[key] = clean;
  }
  const allowedGenres = new Set(["Emo", "Easycore", "Pop-punk", "Alternative rock", "Post-hardcore"]);
  if (!allowedGenres.has(value.genre)) return { error: "Choose one of the available genres." };
  const allowedIdentities = new Set(["Westlake Avenue", "White Noise and Whispers"]);
  if (!allowedIdentities.has(value.projectIdentity)) return { error: "Choose a valid songwriting identity." };
  if (!["single", "dual", "triple"].includes(value.vocalArchitecture)) return { error: "Choose a valid vocal architecture." };
  value.language = "English";
  return { value };
}
function validateRefine(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Request body must be a JSON object." };
  if (typeof body.lyrics !== "string" || !body.lyrics.trim() || body.lyrics.length > 12000) return { error: "lyrics is required and must be no more than 12,000 characters." };
  if (typeof body.instruction !== "string" || body.instruction.trim().length < 2 || body.instruction.length > 1500) return { error: "instruction is required and must be 2–1,500 characters." };
  return { value: { lyrics: body.lyrics.trim(), instruction: body.instruction.trim() } };
}
function validateModelResponse(raw) {
  if (typeof raw !== "string" || !raw.trim()) throw new Error("EMPTY_MODEL_RESPONSE");
  let result;
  try { result = JSON.parse(raw); } catch { throw new Error("INVALID_MODEL_JSON"); }
  if (!result || typeof result !== "object" || typeof result.title !== "string" || !Array.isArray(result.sections) || result.sections.length === 0) throw new Error("INVALID_MODEL_SHAPE");
  const sections = result.sections.map((section, index) => {
    if (!section || typeof section.label !== "string" || !Array.isArray(section.lines) || !section.lines.every(line => typeof line === "string")) throw new Error(`INVALID_MODEL_SECTION_${index}`);
    return { label: section.label.trim(), lines: section.lines.map(line => line.trim()) };
  });
  return { title: result.title.trim(), sections, notes: typeof result.notes === "string" ? result.notes.trim() : "" };
}
async function verifyTurnstile(token, request, env, expectedAction) {
  if (!env.TURNSTILE_SECRET) throw new Error("TURNSTILE_NOT_CONFIGURED");
  if (typeof token !== "string" || !token) return false;
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET);
  form.append("response", token);
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) form.append("remoteip", ip);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  if (!response.ok) return false;
  const result = await response.json();
  return result.success === true && result.hostname === new URL(request.url).hostname && result.action === expectedAction;
}
async function callOpenAI(prompt, env) {
  if (!env.OPENAI_API_KEY) throw new Error("OPENAI_NOT_CONFIGURED");
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: env.OPENAI_MODEL || "gpt-4o-mini", temperature: 0.9,
      response_format: { type: "json_object" }, max_tokens: 3000,
      messages: [{ role: "system", content: prompt.system }, { role: "user", content: prompt.user }]
    })
  });
  if (!response.ok) {
    const err = new Error("OPENAI_UPSTREAM_ERROR");
    err.status = response.status === 429 ? 503 : 502;
    throw err;
  }
  const payload = await response.json();
  return validateModelResponse(payload.choices?.[0]?.message?.content);
}
function secureHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  headers.set("content-security-policy", "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
        "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400"
      }});
      if (url.pathname === "/api/config" && request.method === "GET") return json({
        turnstileSiteKey: (env.TURNSTILE_SITE_KEY || "").startsWith("REPLACE_") ? "" : (env.TURNSTILE_SITE_KEY || ""),
        service: "Westlake Avenue Lyrics Studio"
      });
      if (url.pathname === "/api/health" && request.method === "GET") return json({ status: "ok", service: "westlake-lyrics-studio", model: env.OPENAI_MODEL || "gpt-4o-mini" });
      if (!["/api/generate", "/api/refine"].includes(url.pathname)) return apiError(404, "NOT_FOUND", "API route not found.");
      if (request.method !== "POST") return apiError(405, "METHOD_NOT_ALLOWED", "Use POST for this endpoint.");
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      if (env.API_RATE_LIMITER) {
        const { success } = await env.API_RATE_LIMITER.limit({ key: ip });
        if (!success) return apiError(429, "RATE_LIMIT_EXCEEDED", "Too many requests. Please try again in a minute.");
      }
      const contentLength = Number(request.headers.get("content-length") || 0);
      if (contentLength > 20000) return apiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large.");
      let body;
      try { body = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Request body must contain valid JSON."); }
      const validation = url.pathname === "/api/generate" ? validateGenerate(body) : validateRefine(body);
      if (validation.error) return apiError(400, "VALIDATION_ERROR", validation.error);
      if (!env.TURNSTILE_SECRET || !env.TURNSTILE_SITE_KEY) return apiError(503, "ANTI_BOT_NOT_CONFIGURED", "The site is not fully configured yet. Please try again later.");
      let captchaValid = false;
      try {
        captchaValid = await verifyTurnstile(body.turnstileToken, request, env, url.pathname === "/api/generate" ? "generate" : "refine");
      } catch { return apiError(503, "ANTI_BOT_UNAVAILABLE", "Bot verification is temporarily unavailable."); }
      if (!captchaValid) return apiError(403, "BOT_CHECK_FAILED", "Please complete the human verification and try again.");
      try {
        const prompt = url.pathname === "/api/generate" ? buildLyricsPrompt(validation.value) : buildRefinePrompt(validation.value);
        return json({ success: true, data: await callOpenAI(prompt, env) });
      } catch (error) {
        if (error.message === "OPENAI_NOT_CONFIGURED") return apiError(503, "SERVICE_NOT_CONFIGURED", "The generation service is not configured yet.");
        if (error.message.startsWith("INVALID_MODEL") || error.message === "EMPTY_MODEL_RESPONSE") return apiError(502, "MODEL_RESPONSE_ERROR", "The AI returned an unexpected response. Please try again.");
        if (error.status === 503) return apiError(503, "AI_BUSY", "The AI service is busy. Please try again shortly.");
        console.error("Lyrics API failure:", error.message);
        return apiError(502, "GENERATION_FAILED", "The server could not complete your request. Please try again.");
      }
    }
    if (env.ASSETS) return secureHeaders(await env.ASSETS.fetch(request));
    return apiError(404, "NOT_FOUND", "Not found.");
  }
};