# Westlake Avenue — Lyrics Studio

A public, dark-themed AI lyric-writing studio built for Cloudflare Workers. The Worker serves the browser interface and API from the same origin.

## Features

- Generate original lyrics from a creative brief.
- Refine a complete existing draft.
- Two distinct songwriting identities: Westlake Avenue and White Noise and Whispers.
- White Noise and Whispers intimate acoustic emo profile: acoustic guitar, sixteenth-note-swing cajon, close-miked mid-range lead vocal and small-room dynamics.
- Emo-focused style-cue selectors with a fully editable field for additional genres and influences.
- Structured output: title, sections, lines and creative notes.
- Copy lyrics and export a .txt file.
- Server-side OpenAI API calls; the API key is never sent to the browser.
- Cloudflare Turnstile verification on generation and refinement, including hostname and action checks.
- Per-IP Cloudflare rate limiting (6 requests per minute; approximate and location-scoped).

## Deploy from GitHub with Cloudflare

1. Open Cloudflare Dashboard → Workers & Pages → Create application → Connect to Git.
2. Authorize GitHub and select fahmifatah85-debug/westlake-lyrics-studio.
3. Use the repository root as the project root. There is no frontend build step; the Worker serves ./public.
4. Create a Turnstile widget and allow the hostname you plan to use.
5. In Worker Settings → Variables and Secrets, add:
   - Secret OPENAI_API_KEY
   - Secret TURNSTILE_SECRET
   - Plain-text variable TURNSTILE_SITE_KEY
   - Optional plain-text variable OPENAI_MODEL = gpt-4o-mini
6. Ensure ratelimits[0].namespace_id is unique within your Cloudflare account; change it if Cloudflare reports a conflict.
7. Deploy the Worker and note its workers.dev URL.
8. Test https://YOUR-WORKER-URL/api/health, then test generation and refinement.

The UI can load before secrets are configured, but generation/refinement will remain unavailable until OpenAI and Turnstile settings are supplied.

## Local development

Requires Node.js 18+.

```bash
cp .dev.vars.example .dev.vars
# Edit .dev.vars with local development credentials.
npm install
npm run dev
```

Use Turnstile test keys for local development and configure localhost as an allowed hostname. Never commit .dev.vars.

## API

- GET /api/health
- GET /api/config — returns the public Turnstile site key only.
- POST /api/generate
- POST /api/refine

Generation fields: theme (required, 2–200 characters), genre, mood, language, keywords, structure, and turnstileToken.

Refinement fields: lyrics (required, up to 12,000 characters), instruction (required, 2–1,500 characters), and turnstileToken.

## Public-launch safeguards

- Set an OpenAI project usage budget and alerts before sharing the public URL. API billing is separate from ChatGPT.
- The rate limiter is approximate and location-scoped, not a strict global quota.
- For wider public use, consider authentication, per-user quotas, a global spend guard and abuse monitoring.
- Never publish OPENAI_API_KEY, TURNSTILE_SECRET or .dev.vars.
- The Turnstile site key is public by design; the secret key is not.

## Project structure

- public/index.html
- public/styles.css
- public/app.js
- src/index.js
- src/promptBuilder.js
- .dev.vars.example
- .gitignore
- package.json
- wrangler.toml
- README.md


## Constraint-led songwriting workflow

The generator uses a two-pass songwriting method:

1. **Pass 1 — Raw narrative:** establish a specific scene, physical props, narrator objective and narrative turn before drafting lyrics.
2. **Pass 2 — Meter and vocal engineering:** apply syllable cadence, stress pattern, internal/slant rhyme, assonance, alliteration, vowel targets and vocal-role assignments.

The generation form exposes fields for scene, props, narrative turn, syllable cadence, stress, rhyme/sound plan, phonetic targets, vocal architecture, vocal roles and a hard "Do Not Use" blacklist. The default blacklist is: shadows, echo, ashes, shattered, silence, ghost, drowning, chains, bleed, scar, whisper and void.

Three-vocal architecture separates the clean lead (melody/regret/rationalization), lead scream (panic/blunt truth/intrusive thought) and backing shout (1–3 word percussive punctuation). The two project identities remain distinct. Refinement also applies the meter, phonetic and blacklist audit.
