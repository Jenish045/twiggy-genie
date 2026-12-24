# Twiggy Genie

Twiggy Genie is a food discovery and ordering application built with Next.js App Router. It includes Neon/Drizzle storage, Better Auth, an evaluation bearer-token flow, a stateless MCP server, a Gemini-backed Genie workspace, and commerce APIs. Secrets are read only by server routes and are not committed.

## Local setup

1. Use Node.js 22 or later and npm.
2. Copy `.env.example` to `.env.local` and set `DATABASE_URL`, `BETTER_AUTH_SECRET` (at least 32 characters), `BETTER_AUTH_URL` (`http://localhost:3000` locally), and a Gemini Developer API Free Tier `GEMINI_API_KEY`.
3. Configure `GEMINI_MODEL=gemini-3.5-flash-lite`. Genie uses this sole approved model for unary function calling, bounded transient retries, and app-level SSE progress.
4. Run `npm install` and `npm run db:migrate`.
5. Run `npm run data:import` to idempotently import the supplied restaurants and dishes.
6. Run `npm run dev`.

Genie uses the Google Gen AI SDK on the server. If Gemini is unavailable or its free quota is exhausted, the UI shows an operational error; it does not claim an answer or switch to a paid provider. Checkout is a simulated order workflow; no payment processing is implemented.

## Database and dataset

`src/db/schema.ts` is the Drizzle schema. `drizzle.config.ts` and `drizzle/migrations/` contain the migrations. Generate schema changes with `npm run db:generate`; apply them with `npm run db:migrate`.

`npm run data:check` validates the original 120 restaurant records, 3,000 dish records, and all 40 intent records, checks IDs/references, and verifies that the eight injection-bearing restaurant descriptions remain present. `npm run data:import` validates source records, upserts in batches, and checks database counts. Original IDs and descriptions are preserved.

## API outline

- Better Auth: `/api/auth/**` (email/password signup, login, logout, and session endpoints).
- User preferences/address: `GET` and `PATCH /api/profile`.
- Evaluation token: `POST /api/eval/token` with `{ "diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500 }`; response is `{ "token": "..." }`.
- User MCP tokens: `POST /api/auth/tokens` with an optional label; `DELETE /api/auth/tokens/{tokenId}` revokes a token.
- Discovery: `GET /api/restaurants?city=Bengaluru&cuisine=South%20Indian&open=true&vegetarian=true`.
- Menus and dish detail: `GET /api/restaurants/{restaurantId}/menu?diet=veg&maxPrice=300` and `GET /api/dishes/{dishId}`. Restaurant pages read the complete menu from Neon and add selected dishes to the same cart used by Genie and MCP.
- Favorites: `GET /api/favorites` lists the signed-in user's saved restaurants; `POST /api/favorites` accepts `{ "restaurantId": "R001", "saved": true }` (or `false` to remove it).
- Cart: `GET /api/cart`, `POST /api/cart` with `{ "restaurantId": "R001" }`, `POST /api/cart/items` with `{ "dishId": "D0001", "quantity": 1 }`, and `PATCH`/`DELETE /api/cart/items/{itemId}`.
- Checkout simulation: `POST /api/orders/preview`, then `POST /api/orders` with `{ "confirmationId": "...", "approveOver2000": true }` when the preview requires additional approval.
- Order history/tracking/cancellation: `GET /api/orders`, `GET /api/orders/{orderId}`, `POST /api/orders/{orderId}/advance`, and `POST /api/orders/{orderId}/cancel`.
- Genie streaming chat: `POST /api/genie/chat` with a Twiggy bearer token. The server uses `gemini-3.5-flash-lite`, executes independent reads concurrently (maximum three), serializes mutation batches, and emits assistant text, structured tool results and activity events as Server-Sent Events. Discovery can search restaurants and suitable menu items in one composite workflow; routine results are rendered directly by the client.
- Weather: `GET /api/weather?city=Bengaluru` returns current Open-Meteo conditions, today's forecast and safe menu recommendations for the selected city. `/weather` can add recommendations to the existing cart.
- Group ordering: `POST /api/groups` creates a host group and returns a one-time invitation token. Authenticated users join using `POST /api/groups/join`; `GET /api/groups/{id}` reads shared state; `POST /api/groups/{id}` manages contributions, locks, previews and host checkout. `/groups` refreshes shared state every five seconds.
- MCP Streamable HTTP: `GET`/`POST`/`DELETE /mcp`. Every request requires a valid Twiggy bearer token. Obtain a compatible evaluation token using `POST /api/eval/token`; no website login is needed.

The exact registered MCP tools are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`. MCP clients and Genie share one registry and the same commerce service handlers. Requests authenticate independently; session state and cart/order data live in Neon. Cart mutation calls support idempotency keys, and order placement remains protected by single-use, expiring previews.

Authenticated routes accept the Better Auth browser session or a Twiggy bearer token in `Authorization: Bearer <token>`. Evaluation tokens contain 256 random bits; only SHA-256 hashes are stored. Profile and cart/order reads are user-scoped.

Cart totals currently use a ₹0 delivery fee because the supplied dataset defines no delivery charge. ETA is preparation time plus straight-line Haversine travel time at `DELIVERY_SPEED_KMH` (default 22 km/h). Evaluation users use deterministic city anchors; registered profiles can store address coordinates.

## Checks and live integration tests

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run data:check
npm run images:check
npm run eval:mocked
npm run test:mcp
npm run test:genie
npm run verify:gemini
npm run evaluate:intents
```

`test:mcp` uses the official MCP TypeScript client against the local Streamable HTTP endpoint and Neon, creates isolated evaluation users, and removes them afterward. `test:genie` uses the configured Gemini key and Neon to check model function calls, streaming, multi-turn context, and cart changes. `verify:gemini` checks text, function calling and a multi-turn tool result with the single approved model. `evaluate:intents` runs the supplied intents live and requires available Gemini quota. These integration checks need a reachable app and database; Gemini checks also need the free-tier project to have remaining quota.

`eval:mocked` loads all 40 official intent fixtures, uses an injected deterministic structured model adapter, executes the production `executeToolBatch` and composite `executeAgentTool` workflow, and supplies isolated copies of the source restaurant/dish data with the real dietary domain rules. It asserts 40 fixtures, zero Gemini generation calls and zero Gemini API HTTP requests. Latest result: 38 task passes, two no-result cases because no dessert in Mumbai/Hyderabad is both under ₹150 and tree-nut-free, and zero safety constraint violations. It exits non-zero for those task failures. Mocked model cost is ₹0 because it makes zero Gemini requests. Latest isolated-fixture averages are 0.82 app tool executions, 1 simulated orchestration round, and 0.75 ms. The per-intent report is `docs/MOCKED_AGENT_EVALUATION.json`; these values do not measure live Gemini, Neon or browser latency. `images:check` validates local raster photo mappings and currently fails with 0/120 restaurant and 0/3,000 dish photographs. See `docs/IMAGE_SOURCES.md`.

## Feature status

- Implemented: restaurant discovery and full menu details with dataset-backed price/diet/allergen/prep/rating details; deterministic local food illustrations keyed by source IDs (photography still missing); persistent restaurant favorites and a `/favorites` route; shared cart quantity/remove controls and checkout preview/confirmation; editable profile preferences; live Genie chat with a Genie-first homepage prompt, quick-add result cards and contextual basket; Neon schema and migrations; dataset import; Better Auth and evaluation-token flows; commerce APIs; stateless MCP endpoint with all eight tools; persistent group ordering with invitation tokens, per-member safety and consolidated host checkout; cached weather-aware recommendations; Gemini unary function calling with bounded retry and no-paid-fallback behavior. The group dashboard at `/groups` starts and joins groups and lists the user's memberships. The city picker is searchable and updates shared city preference.
- Verified in local live runs: Neon migrations and dataset import; group tables applied additively; restaurant and dish counts remain 120 and 3,000; read-only restaurant discovery plan reviewed; Flash-Lite text/function-call/tool-result checks. Full live application integration is tracked by `npm run test:mcp` and `npm run evaluate:intents`.
- Not deployed: the user deferred Vercel. No public URL or external-network compatibility is claimed.

## AI usage

Production Gemini calls use only `gemini-3.5-flash-lite` through the Google Gen AI SDK and Gemini Developer API Free Tier. No Google Search/Maps grounding, paid inference tier, or other provider is enabled. Tool usage telemetry records model request counts, duration, HTTP status, retry count, token counts and application tool/operation counts without logging the key, prompt or personal data. The mocked 40-intent regression executes all 40 cases with zero Gemini calls and zero Gemini API HTTP requests; 38 tasks pass, and two have no matching safe menu data in the profile city. The separate live Gemini evaluation remains at 3 confirmed passes and 37 quota-blocked cases from the previous run.
