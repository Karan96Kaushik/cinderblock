# Vertex Gemini model choice (Cinderblock v2)

## Default today

The app default is **`gemini-3.6-flash`** (`lib/vertex/client.ts`, overridable via `GOOGLE_VERTEX_MODEL`).

## Deprecation and pricing

- **`gemini-3.6-flash`** is listed as **deprecated** on [providers.dev](https://providers.dev/entries/google-vertex/gemini-3.6-flash). Plan a migration before it is removed from Vertex Model Garden.
- **Flash pricing** (input / output per 1M tokens) increases **1 Jan 2027** from **$0.75 / $3.75** to **$1.50 / $7.50** ([Cloud Model Garden pricing](https://cloud.google.com/model-garden/pricing)). Budget form-check video (higher fps + `MEDIA_RESOLUTION_HIGH`) and BCA multimodal calls accordingly.
- Newer **3.7 / 3.8 Flash** tiers are priced similarly at the 2027 tier; evaluate latency and quality on BCA PDF/photo and short video before switching the default.

## Cost estimates

The live AI scripts (`npm run test:vertex`, `npx tsx scripts/test-coach-*.ts`, `npx tsx scripts/test-ai-features.ts`) print the estimated cost of each case and per 1,000 requests. Prices are in `lib/vertex/cost.ts`; update them there when Google changes them or when switching to a model that is not listed.

## When to use which API

| Use case | API |
|----------|-----|
| Existing coach chat, `requestStructuredJson` via OpenAI-compat | `VertexClient.chatCompletion` |
| BCA parse, food photo, form video with `responseSchema`, `videoMetadata.fps`, per-part `mediaResolution` | `generateContent` (`lib/vertex/generate-content.ts`) |

## Owner decision (F0)

Standardise on a non-deprecated Flash variant before **Jan 2027** and set `GOOGLE_VERTEX_MODEL` in Amplify secrets for v2 branch Lambdas. Until then, compat and native clients share the same env override.