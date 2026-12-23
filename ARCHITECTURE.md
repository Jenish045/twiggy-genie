# Twiggy Genie architecture foundation

## Current shape

The existing Next.js App Router scaffold is retained. `src/app` owns route entry points and global styling; `src/components` contains shared presentation; `src/features` contains feature UI; `src/lib/catalog.ts` reads local static data for non-commerce presentation; `src/server` contains server-only business primitives; `drizzle/` contains SQL migrations; `scripts/` contains data preparation and live integration checks.

The homepage and discovery views remain intact. Genie is a client workspace with editable food preferences, persisted browser conversation context, SSE responses and an interactive basket/checkout panel.

## Planned server boundaries

- Route handlers validate HTTP input and delegate to feature services.
- Commerce services enforce ownership, dietary/allergen policy, order rules, confirmation lifecycle, and ETA.
- The MCP tool registry at `src/server/mcp/tools.ts` owns schemas and execution. Both the external MCP server and Genie call these same handlers.
- MCP uses Vercel's `mcp-handler` v2 at `/mcp` with stateless Streamable HTTP; bearer tokens are resolved independently on every request.
- Gemini uses the server-side Google Gen AI SDK, pinned primary/fallback model IDs, structured function calls, and SSE output. Commerce tool actions use durable request idempotency keys.

## Data and identity

The Drizzle schema includes Better Auth-compatible user/session/account/verification tables, user profiles, hashed API tokens, evaluation rate limits, durable tool idempotency records, source restaurant/dish records, user-owned carts, order snapshots, status history, and version-bound confirmations. Foreign keys and composite ownership constraints establish data integrity. Migrations have been applied to Neon and the source dataset imported.

`scripts/import-dataset.ts` validates source counts, record fields, unique IDs and restaurant references, then performs idempotent upserts. It verifies final counts after import. `scripts/prepare-seed.mjs` is an offline source integrity check. Original restaurant descriptions remain unchanged and must be treated as untrusted data.

## ETA

ETA is preparation minutes plus straight-line Haversine distance divided by a fixed travel speed. The default is 22 km/h and can be overridden by `DELIVERY_SPEED_KMH`. Evaluation profiles with only a city use deterministic anchors in `src/server/delivery/eta.ts`; normal saved addresses should provide their own coordinates. This is an estimate, not a road-routing promise.

## Dependency and compatibility status

Next.js 16.5.3 route handlers use Web `Request` and `Response` APIs, and installed route-handler/Cache Components docs were consulted. Neon, Drizzle, Better Auth, MCP SDK v2/client v2, `mcp-handler` v2 and Google Gen AI SDK are installed. The official MCP client passed local Streamable HTTP and commerce safety workflows. Gemini accepted the configured key and the pinned fallback generated successfully; provider 503/429 capacity and free-tier rate-limit errors remain an operational limit. No external deployment has been tested.
