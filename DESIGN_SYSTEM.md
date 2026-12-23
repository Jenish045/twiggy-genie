# Twiggy design system

## Brand direction

Twiggy is a warm, editorial food discovery experience. The interface should feel personal and appetising, with calm space around food photography and clear controls. Use one visual language across discovery, Genie, account, cart and order screens.

## Tokens

| Token | Value | Use |
|---|---|---|
| Paper | `#FBF8F1` | Main page canvas |
| White | `#FFFEFA` | Cards and controls |
| Ink | `#282621` | Primary text and dark buttons |
| Muted | `#827D72` | Supporting copy |
| Coral | `#E9654F` | Primary action and highlights |
| Sage | `#647B60` | Positive status and secondary accent |
| Sage pale | `#E8EEE4` | Soft panel backgrounds |
| Saffron | `#EDB74B` | Occasional warm detail |
| Line | `#EAE5DA` | Borders and dividers |

DM Sans is the interface face; Fraunces is reserved for large editorial headings. Keep small labels tracked and quiet. Use coral for one clear action per area, sage for calm success states, and saffron sparingly.

## Components and behaviour

- Navigation stays consistent and sticky on wide screens; mobile keeps the brand and one compact explore control.
- Buttons use rounded pill geometry, legible labels, and visible disabled states. Primary actions use coral; secondary actions stay quiet or use ink.
- Cards use warm white, fine neutral borders, 16–20px corners, and restrained hover lift. Food imagery must not imply menu details that are not present in the data.
- Forms have explicit labels, keyboard focus, comfortable touch targets, and clear validation/error states.
- Motion is short and purposeful. Respect `prefers-reduced-motion`.
- Responsive layouts collapse columns before text or controls become cramped. Avoid horizontal overflow at phone widths.

## Current preview boundary

Homepage, restaurant discovery, and Genie workspace are visual foundations. Restaurant metadata comes from the supplied JSON dataset. Food photos are illustrative remote Unsplash images. The Genie composer only displays local preview interactions; it does not call a model, MCP tool, API, or commerce service. Restaurant cards do not place orders.

## Component provenance

The current components are original project code and use the existing Tailwind CSS setup. No third-party template or paid block was copied. Future adopted components must be checked for license compatibility and adapted to these tokens before use.
