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
- `projet-*.html`: sixteen individual project pages, linked from Work, with project palettes, typography and next-project navigation.
- `css/project.css`, `js/project.js`: responsive project layouts, scroll reveals and reading progress, respecting reduced-motion preferences.
- `css/main.css`, `css/plugins.css`, `js/`: retained Azurio template layout and animations.
- `img/generated/`: generated branding concept images and optimized crops.
- `fonts/`, `video/`: template media assets.

The Work page links to sixteen individual project galleries with locally saved images under `img/projects/`. `source-manifest.json` records each original source URL, local file, and displayed selection. Retained JPGs have responsive WebP previews. Cartier Saada shows its cover and two remaining identity images. Ciel d’Afrique shows its logo cover and six brochure, signage, and vest images. Deleted catalogue and brochure listings are excluded from the galleries; their source records remain in the manifest with `local_available: false` and `removed_locally: true`. Trakks includes all four source listings, including an external YouTube teaser link.

One original CaffèMobile image (`6dc05ccbc11f505614d1a525a98a5e9f.jpg`) returns HTTP 404 on Urban Fusion; it is marked unavailable in the manifest and excluded from the gallery.

The home page concepts ESSENCE, MAISON ATLAS and NOVA remain illustrative concepts. Contact uses a mailto link. Google Fonts supplies the template typefaces.

Use of the original Azurio template assets remains subject to its license.

Six additional projects use images supplied in `img/projects 1/`: A&A Ambulance Service, B2L / Témara Textiles, Bakkal, Booker Studio, Dunes & Désert, and MACMA. Responsive WebP copies live under `img/projects/`; originals are preserved in the supplied folder. Booker and MACMA each contain eight gallery images, including the additional advertising and brand-guideline artwork supplied later. Superseded Bakkal images in `OLD/` are not included. `img/projects/additional-projects-manifest.json` records the supplied image paths, optimized files, and original project descriptions where available. B2L and Bakkal are described from the supplied artwork because they are not listed in the old portfolio.

The Studio expertise section and home introduction adapt the former agency’s positioning and services from https://urbanfusion.agency/about to Feedback’s voice. Historical statistics and old contact details have not been migrated.
