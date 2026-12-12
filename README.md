# tianhaoluo.com

Tianhao Luo’s personal website. GitHub Pages serves the root of the main branch at [tianhaoluo.com](https://tianhaoluo.com).

## Preview and edit

Open `index.html` directly, or run `python3 -m http.server 8000 --bind 127.0.0.1` here and visit [localhost](http://127.0.0.1:8000/). The site has no build step, framework, external font requests, or runtime dependencies.

- `index.html` contains the profile, news, projects, publications, experience and contact information. It also includes the inline icon definitions and structured data.
- `site.css` sets the type, colors, layout, and responsive breakpoints. Start with the variables in `:root`.
- `site.js` controls the navigation, photo gallery, filters, disclosures, and scroll effects. Education and Industry are always visible under Experience.
- `scales.js` generates the particle models and times the typewriter to the same clock. The static poster is `helix.webp`. The logo and favicon share `monogram.svg`.

Keep the inline JSON-LD graph and `profile.json` identical. If facts change, check the corresponding entries in `llms.txt` and update the appropriate last-modified dates in `sitemap.xml`.

## Adding content

Add news in reverse chronological order to `.news`, including a machine-readable date. To add a research project, copy a `.tl-item`, give it a unique `data-id`, and use the same suffix on both its button and its panel. Update their ARIA references together. The space-separated `data-themes` values correspond to the filter buttons. Counts are derived from the list. Existing IDs support links such as [spatial projects with PATCH open](https://tianhaoluo.com/#research?t=spatial&o=sp).

## Interactive figure

The four scales share 24,000 points. Their geometry is generated on demand. Edit the stage poses at the beginning of `scales.js`, the palette in `C`, or the functions that generate each model. The controls let readers choose a scale and pause playback. Click the figure to advance, drag to turn, or focus it and use the keyboard. Drawing pauses outside the viewport. Reduced motion starts with playback off. Without WebGL2, a 2D software renderer animates the same 3D geometry. Selecting a scale keeps playback running unless the reader pauses. Each stage rotates for 2.6 seconds and then morphs for 1.4 seconds. For visitors without JavaScript, `scales.mp4` provides a muted loop with native controls. It is skipped under reduced motion.

Before publishing, check narrow and wide layouts, keyboard navigation and the mobile menu, all four scales, project filtering and deep links, and the Education and Industry anchors. Keep the domain in `CNAME` unchanged. Pushing to main updates the public site.
