# Twiggy Genie design system

## Direction

Twiggy Genie is a warm, food-first ordering product. The interface pairs editorial food imagery and expressive Fraunces headings with compact, readable DM Sans controls. Genie is a primary ordering path on the homepage and a full conversational workspace; conventional browsing stays available through the same navigation.

The four inspected references in `references/UI_References/` combine food-led hero compositions, dense but clear menu cards, restaurant browsing, and focused AI workspaces. The implementation uses those layout cues while keeping the supplied dataset and Indian menu context central. Competition-brief screenshots are requirements, not visual references.

## Tokens

| Token | Value | Use |
|---|---|---|
| Canvas | `#FAF7F0` | Main page background |
| Surface | `#FFFDF9` | Cards, menus and controls |
| Ink | `#292721` | Primary text |
| Muted | `#797365` | Supporting text and metadata |
| Tomato | `#E85F48` | Primary actions and selected emphasis |
| Tomato dark | `#C94B37` | Pressed and high-contrast accent |
| Sage | `#637C5C` | Positive and dietary-safe context |
| Saffron | `#E9B74F` | Small highlights and rating details |
| Border | `#E8E2D6` | Dividers, outlines and field edges |

DM Sans is used for interface text. Fraunces is reserved for editorial headlines and select menu titles. Body text remains readable at 13–15px; compact metadata uses 10–11px with strong contrast. Content uses a 1,200px maximum width, a 4/8/12/16/24/32/48/64 spacing rhythm, and 16–26px card radii.

## Layout and components

- Desktop navigation keeps Explore, Genie, Group Order and Weather visible. Cart, account and city controls have independent, non-overlapping space. Mobile navigation opens a full-width surface with touch-size links.
- The homepage gives Genie a real prompt field and safe, budget-free suggestion starters above discovery sections.
- Genie uses a conversation/result column and a contextual basket panel. On smaller screens it becomes a single column, with the basket following the conversation.
- Restaurant and dish cards use a consistent image ratio, actual dataset details, clear price emphasis and explicit favorite or add controls.
- Restaurant details pair a hero image with verified metadata and a full menu grid. Diet and price filters remain available without inventing dish categories.
- Group ordering uses the same light surfaces and coral primary action as browse and checkout.
- Fields have visible labels, focus rings, keyboard access and error/empty/loading states.

## Images

Restaurant and dish art currently uses deterministic local SVG illustrations keyed by original source IDs. This does not meet the requested real-photo requirement. `src/lib/food-photo-manifest.json` is the target mapping for licensed local raster photographs; it currently has no restaurant or dish mappings. `npm run images:check` validates actual local photo coverage and therefore currently fails. See `docs/IMAGE_SOURCES.md` for the source record and exact coverage.

## Motion and accessibility

Card entry uses a short stagger, cards lift slightly on hover, imagery reveals with a restrained scale, and buttons/popovers have visible state transitions. Reduced-motion preferences disable decorative movement. Keyboard focus is visible, city selection exposes dialog/listbox state, and touch controls keep comfortable hit targets.

## Product boundaries

Restaurant, dish, rating, price, opening and dietary facts come from the supplied dataset and Neon-backed services. ETA is shown only when the API supplies an estimate. Food illustration is visual decoration; authoritative dietary, allergen, budget, membership and ordering checks remain in backend services. Genie uses only the configured Gemini Flash-Lite path in production.
