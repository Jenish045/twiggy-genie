# Twiggy Genie

Twiggy Genie is a food discovery and ordering application built with Next.js App Router. It includes Neon/Drizzle storage, Better Auth, an evaluation bearer-token flow, a stateless MCP server, a Gemini-backed Genie workspace, and commerce APIs. Secrets are read only by server routes and are not committed.

## Local setup

1. Use Node.js 22 or later and npm.
2. Copy `.env.example` to `.env.local` and set `DATABASE_URL`, `BETTER_AUTH_SECRET` (at least 32 characters), `BETTER_AUTH_URL` (`http://localhost:3000` locally), and a Gemini Developer API Free Tier `GEMINI_API_KEY`.
3. Keep the pinned stable models `GEMINI_MODEL=gemini-3.8-flash` and `GEMINI_FALLBACK_MODEL=gemini-3.5-flash-lite` unless Google's stable model availability changes and the project is deliberately re-evaluated.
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
- Menus and dish detail: `GET /api/restaurants/{restaurantId}/menu` and `GET /api/dishes/{dishId}`.
- Cart: `GET /api/cart`, `POST /api/cart` with `{ "restaurantId": "R001" }`, `POST /api/cart/items` with `{ "dishId": "D0001", "quantity": 1 }`, and `PATCH`/`DELETE /api/cart/items/{itemId}`.
- Checkout simulation: `POST /api/orders/preview`, then `POST /api/orders` with `{ "confirmationId": "...", "approveOver2000": true }` when the preview requires additional approval.
- Order history/tracking/cancellation: `GET /api/orders`, `GET /api/orders/{orderId}`, `POST /api/orders/{orderId}/advance`, and `POST /api/orders/{orderId}/cancel`.
- Genie streaming chat: `POST /api/genie/chat` with a Twiggy bearer token. The server runs Gemini function calling against the shared registered tool handlers and emits assistant text and activity events as Server-Sent Events.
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
npm run test:mcp
npm run test:genie
```

`test:mcp` uses the official MCP TypeScript client against the local Streamable HTTP endpoint and Neon, creates isolated evaluation users, and removes them afterward. `test:genie` uses the configured Gemini key and Neon to check model function calls, streaming, multi-turn context, and cart changes. Both need the app running and the free-tier Gemini project to have remaining quota.

## Feature status

- Implemented: responsive Twiggy pages; live Genie chat and editable profile preferences; basket quantity/remove controls; checkout preview and explicit confirmation; Neon schema and migrations; dataset import; Better Auth and evaluation-token flows; commerce APIs; stateless MCP endpoint with all eight tools; Google Gemini function calling with bounded retry and no-paid-fallback behavior.
- Verified in local live runs: Neon migrations and dataset import; Better Auth; commerce API safety; official MCP client protocol negotiation, tool discovery and ordering workflows. Gemini credentials were accepted and both pinned model IDs were tested; actual provider 503s and a later 429 free-tier limit were observed, with the UI returning a quota/temporary error instead of claiming completion.
- Not deployed: no public Vercel URL exists yet, so external-network compatibility is not claimed.

## AI usage

Gemini model calls use the Google Gen AI SDK and the Google Gemini Developer API Free Tier. No Google Search/Maps grounding, paid inference tier, or other provider is enabled. Tool usage telemetry records model, duration, HTTP status, retry count, fallback use, and token counts without logging the key or user prompt.
