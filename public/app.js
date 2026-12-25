const $ = (id) => document.getElementById(id);
let siteKey = "";
let captchaGenerate = "";
let captchaRefine = "";
let generateWidgetId = null;
let refineWidgetId = null;
let currentSong = null;
let toastTimer;

const STYLE_TEMPLATES = {
  "westlake-emo": "Melodic emo with a guitar-driven alternative / post-hardcore edge. One expressive lead vocal by default; conversational, emotionally honest verses that build into urgent, melodic choruses. Use dynamic contrast, purposeful guitar movement and a cathartic release. Keep tempo, key, tuning and instrumentation open unless specified.",
  "white-noise-acoustic-emo": "Stripped-back acoustic emo with post-hardcore emotional intensity. Sparse acoustic guitar playing simplified dotted-eighth-note strumming over acoustic cajon maintaining a steady sixteenth-note swing. Urgent, percussive acoustic strumming, minimal percussion and organic rhythmic interplay. Vocal dynamics shifting from whispered intimacy to raw, strained mid-range lead vocals. Tense emotional build towards a cathartic release without losing the intimate performance character. Raw room acoustics, intimate close-miked vocal recording, natural live-room presence, warm and detailed hi-fi recording. Small-to-medium acoustic venue ambience, close and personal rather than stadium-sized. Acoustic guitar and cajon only; no full drum kit or oversized rock production."
};

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2300);
}
function showView(view) {
  $("emptyState").classList.toggle("hidden", view !== "empty");
  $("loadingState").classList.toggle("hidden", view !== "loading");
  $("errorState").classList.toggle("hidden", view !== "error");
  $("songResult").classList.toggle("hidden", view !== "result");
}
function setBusy(form, busy, message = "Finding the first line...") {
  const button = form.querySelector("button[type=submit]");
  button.disabled = busy;
  button.querySelector("span").textContent = busy ? (form.id === "generateForm" ? "WRITING..." : "REFINING...") : (form.id === "generateForm" ? "GENERATE LYRICS" : "REFINE THIS SONG");
  $("loadingText").textContent = message;
}
function renderSong(song) {
  currentSong = song;
  $("songTitle").textContent = song.title;
  $("sections").replaceChildren();
  for (const section of song.sections) {
    const block = document.createElement("section");
    block.className = "lyric-section";
    const heading = document.createElement("h4");
    heading.textContent = `[${section.label}]`;
    block.appendChild(heading);
    for (const line of section.lines) {
      const p = document.createElement("p");
      p.textContent = line;
      block.appendChild(p);
    }
    $("sections").appendChild(block);
  }
  $("songNotes").textContent = song.notes || "";
  $("outputHeading").textContent = "A new page. A new point of view.";
  showView("result");
}
function songAsText(song) {
  return `${song.title}\n\n${song.sections.map(s => `[${s.label}]\n${s.lines.join("\n")}`).join("\n\n")}\n\n${song.notes || ""}`.trim();
}
async function apiRequest(path, body) {
  const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.success) throw new Error(payload.error?.message || "Something went wrong. Please try again.");
  return payload.data;
}
function getCaptchaToken(kind) {
  const token = kind === "generate" ? captchaGenerate : captchaRefine;
  if (!token) throw new Error("Complete the human verification first.");
  return token;
}
function resetCaptcha(kind) {
  if (!window.turnstile) return;
  if (kind === "generate" && captchaGenerate) { try { window.turnstile.reset(generateWidgetId); } catch {} captchaGenerate = ""; }
  if (kind === "refine" && captchaRefine) { try { window.turnstile.reset(refineWidgetId); } catch {} captchaRefine = ""; }
}
function switchMode(mode) {
  const generate = mode === "generate";
  $("generateTab").classList.toggle("active", generate);
  $("refineTab").classList.toggle("active", !generate);
  $("generateTab").setAttribute("aria-selected", String(generate));
  $("refineTab").setAttribute("aria-selected", String(!generate));
  $("generateForm").classList.toggle("hidden", !generate);
  $("refineForm").classList.toggle("hidden", generate);
}
function mountTurnstile() {
  if (!siteKey || !window.turnstile) return;
  const common = { sitekey: siteKey, theme: "dark", size: "flexible", callback: token => { captchaGenerate = token; }, "expired-callback": () => { captchaGenerate = ""; }, "error-callback": () => { captchaGenerate = ""; } };
  generateWidgetId = window.turnstile.render("#turnstile", { ...common, callback: token => { captchaGenerate = token; }, "expired-callback": () => { captchaGenerate = ""; }, "error-callback": () => { captchaGenerate = ""; }, action: "generate" });
  refineWidgetId = window.turnstile.render("#turnstileRefine", { ...common, callback: token => { captchaRefine = token; }, "expired-callback": () => { captchaRefine = ""; }, "error-callback": () => { captchaRefine = ""; }, action: "refine" });
}
async function loadConfig() {
  try {
    const response = await fetch("/api/config");
    const config = await response.json();
    siteKey = config.turnstileSiteKey || "";
    if (!siteKey) { $("captchaHelp").textContent = "Studio setup is incomplete. Human verification has not been configured yet."; return; }
    const waitForTurnstile = setInterval(() => { if (window.turnstile) { clearInterval(waitForTurnstile); mountTurnstile(); } }, 100);
    setTimeout(() => clearInterval(waitForTurnstile), 10000);
  } catch { $("captchaHelp").textContent = "Could not connect to the studio configuration."; }
}
function applyProjectIdentity(identity) {
  const templateId = identity === "White Noise and Whispers" ? "white-noise-acoustic-emo" : "westlake-emo";
  $("styleTemplate").value = templateId;
  $("styleCue").value = STYLE_TEMPLATES[templateId];
}
$("projectIdentity").addEventListener("change", (event) => applyProjectIdentity(event.target.value));
$("styleTemplate").addEventListener("change", (event) => {
  const template = STYLE_TEMPLATES[event.target.value];
  if (template !== undefined) $("styleCue").value = template;
});
$("generateTab").addEventListener("click", () => switchMode("generate"));
$("refineTab").addEventListener("click", () => switchMode("refine"));
$("generateForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const turnstileToken = getCaptchaToken("generate");
    setBusy(form, true); showView("loading");
    const data = await apiRequest("/api/generate", {
      theme: $("theme").value, genre: $("genre").value, mood: $("mood").value,
      language: $("language").value, structure: $("structure").value, keywords: $("keywords").value,
      styleCue: $("styleCue").value, projectIdentity: $("projectIdentity").value,
      scene: $("scene").value, props: $("props").value, narrative: $("narrative").value,
      syllablePattern: $("syllablePattern").value, stressPattern: $("stressPattern").value,
      rhymePlan: $("rhymePlan").value, phonetics: $("phonetics").value,
      vocalArchitecture: $("vocalArchitecture").value, vocalRoles: $("vocalRoles").value,
      blacklist: $("blacklist").value, turnstileToken
    });
    renderSong(data);
  } catch (error) { $("errorState").textContent = error.message; showView("error"); }
  finally { setBusy(form, false); resetCaptcha("generate"); }
});
$("refineForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const turnstileToken = getCaptchaToken("refine");
    setBusy(form, true, "Working through the lines..."); showView("loading");
    const data = await apiRequest("/api/refine", { lyrics: $("sourceLyrics").value, instruction: $("instruction").value, turnstileToken });
    renderSong(data);
  } catch (error) { $("errorState").textContent = error.message; showView("error"); }
  finally { setBusy(form, false); resetCaptcha("refine"); }
});
$("copyBtn").addEventListener("click", async () => {
  if (!currentSong) return;
  try { await navigator.clipboard.writeText(songAsText(currentSong)); showToast("LYRICS COPIED TO CLIPBOARD"); }
  catch { showToast("CLIPBOARD ACCESS WAS BLOCKED"); }
});
$("downloadBtn").addEventListener("click", () => {
  if (!currentSong) return;
  const blob = new Blob([songAsText(currentSong)], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${currentSong.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "westlake-lyrics"}.txt`;
  anchor.click();
  URL.revokeObjectURL(url);
});
$("sendToRefineBtn").addEventListener("click", () => {
  if (!currentSong) return;
  $("sourceLyrics").value = songAsText(currentSong);
  $("instruction").value = "PASS 2: Audit syllable counts and stress against the intended cadence; improve internal/slant rhyme and phonetic singability. Preserve concrete imagery and the song identity. Do not introduce cliché blacklist terms.";
  switchMode("refine");
  document.querySelector(".control-panel").scrollIntoView({ behavior: "smooth", block: "start" });
});
loadConfig();