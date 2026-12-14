const $ = (id) => document.getElementById(id);
let siteKey = "";
let captchaGenerate = "";
let captchaRefine = "";
let generateWidgetId = null;
let refineWidgetId = null;
let currentSong = null;
let toastTimer;

const STYLE_TEMPLATES = {
  "melodic-emo": "Tempo: [BPM, mid-fast with a dynamic push]\nKey: [Key]\nTuning: [Standard / Drop D]\nGuitars: Bright, ringing chords; melodic lead motifs; restrained, picked or palm-muted verses opening into wide choruses.\nRhythm: Driving bass that follows and answers the guitar; live drums with energetic transitions and fills.\nVocals: One expressive lead vocal; intimate conversational verses, rising pre-chorus and an open, emotionally direct chorus.\nArrangement: Build gradually; create contrast between restrained verses and a cathartic final chorus.",
  "acoustic-emo": "Tempo: 78 BPM\\nKey: D minor\\nMeter: 6/4 cathartic chorus with unresolved suspension\\nGuitars: Fingerpicked acoustic intro opening into dotted-eighth strumming.\\nRhythm: Swinging acoustic cajon; sparse verses building into a full chorus.\\nVocals: Breathy male tenor in half-spoken talk-sing; strained fry harmonies and soft chorus harmony pads; whisper-to-push dynamics.\\nProduction: Close-mic live-room recording, light tape texture, spacious vocal reverb and natural decay.",
  "pop-punk": "Tempo: [BPM, energetic and forward-moving]\nKey: [Key]\nTuning: [Standard / Drop D]\nGuitars: Tight palm-muted verse riffs, bright power chords and memorable melodic hooks.\nRhythm: Punchy bass locked to kick; fast, tight drums with driving snare and fills into choruses.\nVocals: One melodic lead vocal; conversational verses and a big, immediate singalong chorus.\nArrangement: Keep momentum high; use short transitions, dynamic lifts and a strong final chorus.",
  "easycore": "Tempo: [BPM, fast and high-energy]\nKey: [Key]\nTuning: [Drop C / Drop D / specify]\nGuitars: Heavy low-tuned chugs and breakdown accents balanced with bright melodic power-chord hooks.\nRhythm: Aggressive kick patterns, punchy snare, active bass and clear half-time breakdown options.\nVocals: One lead vocal moving between melodic urgency and forceful delivery; keep the main hook clear and tuneful.\nArrangement: Alternate heavy rhythmic sections with bright melodic releases; make transitions hit hard.",
  "alternative": "Tempo: [BPM, specify feel]\nKey: [Key]\nTuning: [Tuning]\nGuitars: Atmospheric textures, distinctive motifs, open voicings and controlled distortion.\nRhythm: Spacious bass movement and expressive live drums; let groove and dynamics breathe.\nVocals: One intimate, expressive lead vocal with restrained verses and a wider, more intense chorus.\nArrangement: Prioritise atmosphere and tension; use space, gradual builds and purposeful dynamic changes.",
  "post-hardcore": "Tempo: [BPM, specify feel]\nKey: [Key]\nTuning: [Drop D / Drop C / specify]\nGuitars: Interlocking melodic lines, syncopated riffs, heavy accents and expansive chord sections.\nRhythm: Dynamic bass and drums with shifting intensity, syncopation and optional half-time passages.\nVocals: One lead vocal with vulnerable melodic phrasing and controlled intensity; keep the vocal identity consistent.\nArrangement: Build tension through contrast, rhythmic changes and powerful releases; give the bridge a distinct emotional and musical turn.",
  "custom": "Tempo: [BPM]\nKey: [Key]\nTuning: [Tuning]\nGuitars: [Tone, riffs and chord approach]\nRhythm: [Bass and drum feel]\nVocals: [Delivery and range]\nArrangement: [Dynamics and section changes]"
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
    const data = await apiRequest("/api/generate", { theme: $("theme").value, genre: $("genre").value, mood: $("mood").value, language: $("language").value, structure: $("structure").value, keywords: $("keywords").value, styleCue: $("styleCue").value, turnstileToken });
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
  $("instruction").value = "Tighten the phrasing and syllable consistency. Strengthen the emotional payoff without losing the strongest lines.";
  switchMode("refine");
  document.querySelector(".control-panel").scrollIntoView({ behavior: "smooth", block: "start" });
});
loadConfig();