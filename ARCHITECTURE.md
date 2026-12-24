# Twiggy Genie architecture foundation

## Current shape

The existing Next.js App Router scaffold is retained. `src/app` owns route entry points and global styling; `src/components` contains shared presentation; `src/features` contains feature UI; `src/lib/catalog.ts` reads local static data for non-commerce presentation; `src/server` contains server-only business primitives; `drizzle/` contains SQL migrations; `scripts/` contains data preparation and live integration checks.

The warm cream/coral/sage product has a Genie-first homepage, discovery cards, a full menu card grid, group workspace, saved restaurants, and persisted city selection. Genie is a client workspace with editable food preferences, compact persisted conversation context, SSE progress, interactive result cards and a contextual basket/checkout panel. Restaurant and dish art is still SVG illustration; actual local photography is not available. `docs/VISUAL_QA_REPORT.md` records that browser screenshot review is still blocked in the current environment.

## Planned server boundaries

- Route handlers validate HTTP input and delegate to feature services.
- Commerce services enforce ownership, dietary/allergen policy, order rules, confirmation lifecycle, and ETA.
- The MCP tool registry at `src/server/mcp/tools.ts` owns schemas and execution. Both the external MCP server and Genie call these same handlers.
- MCP uses Vercel's `mcp-handler` v2 at `/mcp` with stateless Streamable HTTP; bearer tokens are resolved independently on every request.
- Gemini uses only `gemini-3.5-flash-lite`, with unary function calling, bounded jittered retries, structured usage metrics and app-level SSE progress events. Ordinary turns select a tool plan once; deterministic results render in the client. The `discover_food` composite calls existing restaurant/menu services and runs independent menu reads concurrently with a cap of three. Mutation batches are serialized. Commerce tool actions use durable request idempotency keys.
- `AgentModelAdapter` is the generation boundary: production injects the Gemini implementation at request time; the offline evaluation injects a deterministic structured-call adapter. The mock runner has no Gemini client initialization and asserts zero Gemini API HTTP requests. It uses isolated dataset fixtures and real domain filtering; its per-intent results and two source-data no-result cases are in `docs/MOCKED_AGENT_EVALUATION.json`.
- Group ordering has separate persisted groups, memberships, hashed expiring invitations and participant-owned items. Host checkout validates each participant's current dietary profile, snapshots the shared basket into the existing commerce cart and reuses the existing preview and placement services. `/groups` provides the start/join dashboard, active memberships, host invitation sharing and the group workspace; `/api/groups/**` remains authoritative for every action.
- Weather recommendations retrieve current and daily forecast facts from Open-Meteo, use deterministic city coordinates and a ten-minute cache, and explain literal menu-name matches or fall back to ratings. Composite food discovery can filter by supplied dish-name terms, explicit rupee ceiling and explicit ETA ceiling; ETA uses the existing preparation-time plus city/address travel estimate.

## Data and identity

The Drizzle schema includes Better Auth-compatible user/session/account/verification tables, user profiles, hashed API tokens, evaluation rate limits, durable tool idempotency records, source restaurant/dish records, user-owned carts, group ordering, order snapshots, status history, and version-bound confirmations. Foreign keys and ownership constraints establish data integrity. Additive migrations have been applied to Neon and the source dataset imported.

`scripts/import-dataset.ts` validates source counts, record fields, unique IDs and restaurant references, then performs idempotent upserts. It verifies final counts after import. `scripts/prepare-seed.mjs` is an offline source integrity check. `scripts/check-photography-assets.ts` validates local raster photo files and unique restaurant/dish mappings, and currently reports missing photo coverage. Original restaurant descriptions remain unchanged and must be treated as untrusted data.

## ETA

ETA is preparation minutes plus straight-line Haversine distance divided by a fixed travel speed. The default is 22 km/h and can be overridden by `DELIVERY_SPEED_KMH`. Evaluation profiles with only a city use deterministic anchors in `src/server/delivery/eta.ts`; normal saved addresses should provide their own coordinates. This is an estimate, not a road-routing promise.

## Dependency and compatibility status

Next.js 16.5.3 route handlers use Web `Request` and `Response` APIs, and installed route-handler/Cache Components docs were consulted. Neon, Drizzle, Better Auth, MCP SDK v2/client v2, `mcp-handler` v2 and Google Gen AI SDK are installed. Live Neon connectivity, the additive group migration and the read-only restaurant query plan were checked. Flash-Lite text and function-calling behavior was verified against the Gemini Developer API. No external deployment has been tested.
