# GeoServer AI Icon Assets

This folder contains a first-pass SVG icon asset set for the GeoServer AI Style Studio design.

## Files

- `geoai-icon-sprite.svg`: symbol sprite with navigation, map, status, and action icons.
- `preview/icon-preview.html`: visual preview page for the full set.
- `gis-ai-style-icon.svg`: earlier app-mark exploration.

## Style

- Designed for the dark GIS workstation UI in the design document.
- Uses `currentColor`, so icons can inherit UI token colors.
- Stroke width is tuned for 18-24 px sidebar and toolbar usage.
- Corners and geometry are kept restrained to match a production GIS tool.

## Symbol IDs

Navigation:

- `nav-dashboard`
- `nav-connection`
- `nav-layers`
- `nav-ai-style`
- `nav-styles`
- `nav-icons`
- `nav-publish`
- `nav-cache`
- `nav-settings`

Map and style:

- `map-point`
- `map-line`
- `map-polygon`
- `map-label`
- `map-legend`
- `map-bbox`
- `map-basemap`

Status and action:

- `status-success`
- `status-warning`
- `status-error`
- `status-pending`
- `action-rollback`
- `action-upload`
- `action-preview`
- `action-generate`

## Usage

Inline the sprite once, then reference symbols:

```html
<svg class="icon" aria-hidden="true">
  <use href="#nav-ai-style"></use>
</svg>
```

Recommended CSS:

```css
.icon {
  width: 20px;
  height: 20px;
  color: #8ea4bf;
}

.nav-item.active .icon {
  color: #2f8cff;
}
```
