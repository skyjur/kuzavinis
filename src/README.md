# ZodynasApp v1c3 — progressively loaded web candidate

The HTML contains UI, search/navigation logic and a native gzip loader but no dictionary or morphology data. The versioned gzip search index (`keys`, `forms`, `features`, `refs`, `aliases`, `previews`, `scopedPreviews`, statistics) is requested first; the independent ordered article array is requested only after the index has been verified, parsed and installed in the search engine. The same 34,119 source articles and all previous search data are preserved.

The initial form is interactive before the index is available. Search text and early Enter submissions survive initial loading. When the index is ready, complete result previews and grammar appear; only opening full articles can wait on the second file. A compact spinner and retry controls communicate both phases independently.

The assets use content-addressed paths, SHA-256 integrity verification, and Cache Storage (compressed bytes). Failed downloads can be retried, and corrupt cached files are replaced. A service worker caches the HTML shell separately for offline reloads after a successful initial visit. Browser storage may be unavailable, cleared or evicted. No separate decompression library is required: `DecompressionStream('gzip')` and Web Crypto are built into modern secure-context browsers.

## Build and tests

From the repository root, run `python src/build_web.py` to generate the deployable site in `docs/`. The canonical, independently validated gzip assets and manifest are under `src/data/` and `src/asset-manifest.json`. The build verifies SHA-256 integrity and copies the assets into `docs/data/`, so the deployment can be rebuilt even if the `docs` directory is missing. To introduce a new full runtime JSON input, use `python src/build_web.py --runtime /path/to/runtime-data.json`.

- `node --test tests/search-tests.mjs tests/navigation-tests.mjs` (34 original search/navigation tests)
- `node tests/loading-tests.cjs` (6 asynchronous loading and integrity cases using a DOM/cache harness)
- `node tests/sw-tests.cjs` (simulated service worker lifecycle, cached shell and offline navigation)

These are nonvisual harness tests. Real-browser and Android installation testing still needed; this candidate does not include an explicit Android PWA install manifest/icon.
