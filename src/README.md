# ZodynasApp v1c4 — FLF-inspired theme and progressive loading

v1c4 adds the VU brand palette and linked FLF credit to the welcome screen while preserving the original layout, morphology colors, and responsive controls. The original Lithuanian RGB FLF logo is stored as src/assets/flf-logo.svg (converted from the faculty style guide PDF via pdftocairo -svg); the build copies it to docs/assets. It is displayed on white in both themes and cached by the service worker. This is an independent student project. The existing v1c3 data assets keep the same names/hashes to preserve caches.

The HTML contains UI, search/navigation logic and a native gzip loader but no dictionary or morphology data. The versioned gzip search index (`keys`, `forms`, `features`, `refs`, `aliases`, `previews`, `scopedPreviews`, statistics) is requested first; the independent ordered article array is requested only after the index has been verified, parsed and installed in the search engine. The same 34,119 source articles and all previous search data are preserved.

The initial form is interactive before the index is available. Search text and early Enter submissions survive initial loading. When the index is ready, complete result previews and grammar appear; only opening full articles can wait on the second file. A compact spinner and retry controls communicate both phases independently.

The assets use content-addressed paths, SHA-256 integrity verification, and Cache Storage (compressed bytes). Failed downloads can be retried, and corrupt cached files are replaced. A service worker caches the HTML shell and logo separately for offline reloads after a successful initial visit. Browser storage may be unavailable, cleared or evicted. No separate decompression library is required: `DecompressionStream('gzip')` and Web Crypto are built into modern secure-context browsers.

## Build and tests

From the repository root, run `python src/build_web.py` to generate the deployable site in `docs/`. The canonical, independently validated gzip assets and manifest are under `src/data/` and `src/asset-manifest.json`. The build verifies SHA-256 integrity and copies the assets into `docs/data/`, so the deployment can be rebuilt even if the `docs` directory is missing. To introduce a new full runtime JSON input, use `python src/build_web.py --runtime /path/to/runtime-data.json`.

- `node --test tests/search-tests.mjs tests/navigation-tests.mjs` (34 original search/navigation tests)
- `node tests/loading-tests.cjs` (6 asynchronous loading and integrity cases using a DOM/cache harness)
- `node tests/sw-tests.cjs` (simulated service worker lifecycle, cached shell and offline navigation)

These are nonvisual harness tests. Real-browser and Android installation testing still needed; The PWA manifest now configures standalone installation, 192/512 px icons, a maskable Android icon and Apple touch icon; installation on physical devices remains to be verified. The optional generate_icons.py reproduces the original icons using Pillow; standard builds copy the existing PNGs and manifest.
