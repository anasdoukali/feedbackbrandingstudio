# Feedback Branding Studio

French branding studio website based in Marrakech, with Home, Work, Studio and Contact pages.

## Preview

Serve this directory with any static HTTP server, for example:

```sh
python3 -m http.server 3000
```

Open http://localhost:3000. No build or dependency installation is required.

## Structure

- `index.html`, `work.html`, `studio.html`, `contact.html`: site pages.
- `css/feedback.css`: Feedback branding and responsive adjustments.
- `css/work.css`, `js/work.js`: project galleries and keyboard-accessible image viewer.
- `projet-*.html`: ten individual project pages, linked from Work, with project palettes, typography and next-project navigation.
- `css/project.css`, `js/project.js`: responsive project layouts, scroll reveals and reading progress, respecting reduced-motion preferences.
- `css/main.css`, `css/plugins.css`, `js/`: retained Azurio template layout and animations.
- `img/generated/`: generated branding concept images and optimized crops.
- `fonts/`, `video/`: template media assets.

The Work page links to ten individual project galleries with locally saved images under `img/projects/`. `source-manifest.json` records each original source URL, local file, and displayed selection. The original JPGs are retained alongside responsive WebP previews. Cartier Saada shows the cover, the three images immediately before the last image, and its separate catalogue listing. Ciel d’Afrique shows brochures, signage, and the vest. Trakks includes all four source listings, including an external YouTube teaser link.

One original CaffèMobile image (`6dc05ccbc11f505614d1a525a98a5e9f.jpg`) returns HTTP 404 on Urban Fusion; it is marked unavailable in the manifest and excluded from the gallery.

The home page concepts ESSENCE, MAISON ATLAS and NOVA remain illustrative concepts. Contact uses a mailto link. Google Fonts supplies the template typefaces.

Use of the original Azurio template assets remains subject to its license.
