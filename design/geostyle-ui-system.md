# GeoStyle UI System — Cartographic Studio Light

## Decision

GeoStyle consumer surfaces use one coherent light theme. Map artworks may be dark or colorful, but navigation, creation controls, metadata, and page backgrounds remain light.

The previous Cartographic Cinema direction is rejected because it mixed dark chrome with white controls, enlarged a small work thumbnail into a blurred hero, repeated the same work above and below, and overlaid metadata on already dense cartography.

## Visual thesis

GeoStyle should feel like a contemporary cartography studio: pale drafting paper, crisp ink, restrained indigo actions, accurate map crops, and generous working space.

### Functional palette

- Drafting paper: `#F4F6F3`
- Canvas white: `#FFFFFF`
- Ink: `#172033`
- Muted ink: `#667085`
- Hairline: `#D8DEE7`
- Action indigo: `#3157D5`
- Data teal: `#0C8B78`
- Error red: `#C43D4B`

Maps own all additional color.

### Typography

- Display: Bahnschrift SemiCondensed / Segoe UI Variable Display
- Body: Segoe UI Variable Text / Microsoft YaHei UI
- Utility and provenance: Cascadia Code / Consolas
- No visible interface text below 11.5 px at native desktop scale.

## Layout rules

### Gallery

- The hero is a compact creation introduction, not a duplicated map artwork.
- No background image in the hero.
- Work cards keep the full map image in a dedicated frame.
- Metadata always sits below the image on a solid surface.
- Before appears only on intentional hover or detail comparison.

### Instant creation

- The live map fills the available canvas.
- The camera fits the meaningful data core and accounts for the command surface covering the bottom of the map.
- Creation controls live in one white command surface.
- No nested card borders. Textarea, secondary actions, presets, and Agent status are visually grouped by spacing and a single divider.
- Marketing copy is removed from the working view.

### Work detail

- Live map remains primary.
- A single light information panel holds title, intent, provenance, and Remix.
- Dark map styles are artworks inside a light application shell, not a reason to switch the whole application theme.

## Signature

The signature element is the accurate data frame: every thumbnail and live map is fitted to the meaningful dataset extent, with restrained coordinate and provenance notation. Precision replaces decorative glow, blur, and glass.

## Prohibited patterns

- Mixed dark and light application chrome.
- Upscaled gallery thumbnails used as page backgrounds.
- Repeating a featured work in the hero and the first card.
- Text overlays on dense maps.
- Multiple nested rounded panels and borders.
- Decorative gradients, glow, glass, neon, or workflow ornament.
- Fixed map zooms that leave most of the canvas empty.
