# Marquee

Marquee writes YouTube packaging for an AI film and music studio. You describe a song or short film, pick the type, language and mood, and it gives you nine titles in three styles, a description with a credits block, and 8 to 12 hashtags. The title you pick goes up on a lit cinema sign and into phone and desktop video cards, so you can see where it gets cut off.

This is a prototype. It runs on Google's Gemini API (free tier) with NVIDIA's free development API as the fallback. Both are rate limited and meant for testing. Real use needs a paid key and a shared rate limiter (see Known limits).

## Run it

You need Node 20 or newer.

```bash
npm install
cp .env.example .env.local
```

Put your keys in `.env.local`. Gemini comes from aistudio.google.com and NVIDIA from build.nvidia.com:

```
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODEL=

NVIDIA_API_KEY=nvapi-...
NVIDIA_MODEL=nvidia/nemotron-3-ultra-550b-a55b
NVIDIA_FALLBACK_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b
```

With a Gemini key set, Gemini is the main model and NVIDIA's main model is the one fallback. Without one, the app runs on NVIDIA alone. `AI_PROVIDER=nvidia` forces NVIDIA.

Then:

```bash
npm run dev
```

Open http://localhost:3000. The page loads with a finished example, so it works even before the key is set.

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run build` then `npm start` | Production build and server |
| `npm run lint`, `npm run typecheck` | ESLint and TypeScript |
| `npm run test:models` | Sends English, Hindi and Hinglish topics to candidate NVIDIA models and prints timing, JSON validity and titles. Add `-- --provider gemini` for Gemini |
| `npm run check:contrast` | Checks WCAG contrast for every text and border pair in all three themes |
| `npm run mock:nvidia` | Starts a fake NVIDIA API on 127.0.0.1:4010 for failure testing |

## How it's built

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 and daisyUI 5. Three.js and GSAP draw and animate the sign. zod validates everything that crosses the network, and the `openai` package talks to the OpenAI-compatible endpoints of Gemini and NVIDIA.
- `app/api/generate/route.ts` is the only API route. It handles full generation and single-title regeneration.
- `lib/ai.ts` holds all the provider code and is marked `server-only`: model calls, the fallback and the JSON cleanup. `lib/prompt.ts` (also `server-only`) holds the prompt.
- `components/` holds small client components. `components/SignStage.tsx` decides between the 3D sign and the flat one.
- `lib/marquee3d/` is the Three.js sign. It's a plain class with no React inside, loaded only in the browser once the page is idle.

## Choices

**Models.** The brief asked for NVIDIA, so I first tested five NVIDIA models with one English, one Hindi and one Hinglish topic each (`scripts/test-models.mjs`). Nemotron 3 Ultra was the only one with valid JSON for all three. Kimi K3.1 Pro and Qwen4 timed out, and Nemotron 3.5 Super-VL left out the description.

Ultra's titles still read as AI-written, so I switched the main model to Gemini. On a free AI Studio key, the Pro and Gemini 4 models have no quota (429), 2.5 Flash is retired for new keys (404), and the full Flash models were overloaded or timing out during testing. Gemini 3.5 Flash Lite answered, and with the new prompt it gives the most natural titles of anything tested, usually in 2 to 3 seconds. Because the free tier is unreliable, the fallback is NVIDIA's Nemotron 3 Ultra, which runs on separate infrastructure. Both Flash Lite models share Google's capacity, so one wouldn't make a good fallback for the other.

**Structured output.** Both providers accept strict `json_schema` output, so the server asks for that. If a model rejects it with a 400, the server retries the same model once in plain JSON mode. Reasoning is kept short (`reasoning_effort: low` on Gemini, `chat_template_kwargs` on NVIDIA), and any `<think>` blocks or code fences are stripped before parsing.

**Fallback.** Each attempt has a 20 second timeout, and the SDK's own retries are off. On a timeout, 404, 429, 5xx or unusable JSON, the server tries the fallback once (Gemini to NVIDIA, or a second model on the same provider if `GEMINI_FALLBACK_MODEL` is set), then returns a short error. The route's `maxDuration` is 60 seconds.

**Prompt.** The first prompt asked for "emotional" and "curiosity" titles and got poetic sentences that read as AI. So I studied real uploads from T-Series, Sony Music India, Anuv Jain, Royal Stag Barrel Select Shorts and small Hindi short-film channels, and rebuilt the prompt around what they do:

- Titles are built from parts, not sentences: a short song or film name, then pipe-separated pieces ("Name - Artist (Music Video)", "Name | Hindi Short Film", "Name | One Delivery. One Unexpected Reunion."). The model coins a one-to-three word name and reuses it everywhere.
- Song descriptions open with "Name is out now.", a streaming line, then Audio Credits and Video Credits lists. Film descriptions open with a question hook, "Name, a Hindi short film, streaming now.", a synopsis, then "Directed by - [Director]" credits.
- Hindi titles go Devanagari first, with an optional Roman spelling after a pipe, the way small Hindi channels write them.
- A list of words that read as AI (journey, soulful, whispers, "what happens when") is banned, along with invented years, awards, cast, crew and backstory.

The server also strips invented years, em dashes and exclamation marks, and fills any empty credit line with its placeholder.

**The sign.** It's the one loud element on a quiet page. The flat HTML sign always renders: it sets the layout box, carries the real text for screen readers, and is the fallback. If the browser supports WebGL and reduced motion is off, the 3D sign loads after the page is idle and draws over the same box. Each word is drawn with Canvas 2D in Khand and used as a texture, so Devanagari conjuncts like क्ष and श्रृ render correctly (TextGeometry can't shape them). The 3D sign renders only when something changes and pauses when hidden. It switches to the flat sign if WebGL's context is lost or the frame rate stays below about 25 fps.

**Themes and look.** The interface is light first: a warm white page, white panels with subtle borders, black type in Inter, and violet as the one brand accent. Violet marks the main action, the selected choice, the title on the sign, and focus and hover, so every selected state looks the same. The only dark area is the stage behind the sign, which has a violet neon horizon. Premiere is the dark version of the same system, and Noir is black and white. On a first visit the theme follows the system setting. Every text and border pair passes WCAG AA (`npm run check:contrast`).

The sign has two styles: songs get a violet neon trim and "Now playing", films get warm brass and "Now showing". The preloaded example is labelled "Example", and the form starts with that example's own brief so the two always match.

This departs from the original brief on purpose: the brief fixed Premiere at base `#14213A` with a red primary and Khand for headings. Khand now appears only on the sign.

**Fonts.** Inter for the interface and headings, with Mukta right after it in the stack because Inter has no Devanagari, so Hindi text falls back to Mukta. Khand stays on the sign. All three are self-hosted through `next/font`.

Other additions: edit any title in place, star titles into a Saved list (kept in this browser; removing one asks first), a Clear button for the brief, tooltips on every icon button, and toasts for copy, edit, regenerate and errors.

## Security

- The key is read only on the server (`lib/ai.ts` imports `server-only`) and never uses a `NEXT_PUBLIC_` name. `.env*` is git-ignored except `.env.example`, which has no values. A search of the client bundle, the build output and every project file except `.env.local` found no copy of the key.
- The browser sends only the user's content. The provider, model, base URL, system prompt and token limits are fixed on the server.
- Requests must be POST with `application/json`, come from the same origin (the `Origin` and `Sec-Fetch-Site` headers are checked), and stay under 10 KB. Bodies are validated with strict zod schemas, so unknown fields, wrong types and over-long text are rejected.
- Rate limits: 5 requests a minute per IP, plus a daily cap for the whole app (500 by default, set with `MARQUEE_DAILY_CAP`). Only well-formed requests count. IPs are hashed before they're stored.
- The topic goes to the model inside an `<upload>` block marked as content only, and the server strips any `<upload>` tags a user types. The model has no tools, and no secrets go into the prompt.
- AI output is validated with zod and rendered as plain text. `dangerouslySetInnerHTML` is used once, for the fixed theme script, and never for AI or user text.
- Errors return short, generic messages. The server logs only the failure type: no topics, no IPs, no provider messages.
- Headers: a per-request nonce Content-Security-Policy with `'strict-dynamic'` (no `unsafe-inline` or `unsafe-eval` for scripts in production), `frame-ancestors 'none'`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy`. There are no analytics or third-party scripts.
- `MARQUEE_TEST_BASE_URL` points the server at the mock API for failure tests. It only accepts `http://127.0.0.1` or `http://localhost`, so it can't send traffic or the key anywhere else. Don't set it in production.
- `npm audit` reports no vulnerabilities.

## Known limits

- **Rate limits are per instance.** They live in memory. On Vercel each serverless instance has its own copy and loses it on a cold start, so the real limit is looser than 5 a minute. The limiter sits behind one small interface (`lib/rate-limit.ts`), so a shared store such as Upstash Redis can replace it without touching the route.
- **Free tiers are unreliable.** Gemini's free tier often returns "high demand" errors, which is why NVIDIA is the fallback. Ultra takes 5 to 10 seconds when it's used, so a request that falls back can take 15 to 30 seconds, and up to about 40 if both attempts are slow. A paid Gemini key would make Flash Lite (or full Flash) reliable on its own.
- **Regeneration shares the limit.** Regenerating one title counts toward the 5 a minute.
- **The model doesn't always follow the format.** Now and then it adds a search tag the topic doesn't support ("Monsoon Song" with no rain in the topic) or a small invented detail in an emotional subtitle.
- **Nonces mean no prerendering.** The nonce-based CSP renders the page on each request. Cache Components and partial prefetching are turned off for this reason.
- **Character counts are approximate.** They use code points, so Devanagari vowel signs each count as a character. YouTube's own count may differ slightly.
- **Not tested:** the reduced-motion fallback (the test browser couldn't emulate it) and real CPU throttling on a phone.

## What I'd add next

- A shared rate limiter (Upstash Redis or Vercel KV) and a production NVIDIA key.
- A thumbnail text check, using the same sign renderer, for the words that go on the thumbnail.
- A small automated test suite for the route (bad requests, fallback, rate limit) using the mock API, run in CI.
- Streaming, so titles appear as they're written.

## Deploy on Vercel

1. Push the project to a GitHub repository. `.env.local` stays out because of `.gitignore`.
2. On vercel.com choose Add New, then Project, and import the repository. Vercel detects Next.js, so keep the default build settings.
3. Before the first deploy, open Environment Variables and add these for Production (and Preview if you want preview deploys to work):

   | Name | Value |
   | --- | --- |
   | `GEMINI_API_KEY` | your Gemini key (mark it Sensitive) |
   | `GEMINI_MODEL` | `gemini-3.5-flash-lite` |
   | `NVIDIA_API_KEY` | your NVIDIA key (mark it Sensitive) |
   | `NVIDIA_MODEL` | `nvidia/nemotron-3-ultra-550b-a55b` |
   | `NVIDIA_FALLBACK_MODEL` | `nvidia/nemotron-3.5-lightning-30b-a3b` (used only if you run on NVIDIA alone) |
   | `MARQUEE_DAILY_CAP` | optional, for example `300` |

   Don't add `MARQUEE_TEST_BASE_URL`, and don't give any of these a `NEXT_PUBLIC_` prefix.
4. Deploy.
5. After it's live, check:
   - The page loads with the example, and the theme menu switches themes.
   - One real generation in each language works.
   - The response headers include `content-security-policy` (DevTools, Network, the document request).
   - The browser console shows no CSP errors, and the 3D sign appears on a desktop browser.
   - Six quick generations in a row give a "lot of requests" message on the sixth. Because of the per-instance limiter this isn't guaranteed on Vercel.
6. If you change an environment variable later, redeploy so the new value is picked up.

To roll back, open the project's Deployments tab, pick the last good deployment and choose Promote to Production.
