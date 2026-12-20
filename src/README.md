# ZodynasApp v1c3 — progressively loaded web candidate

The HTML contains UI, search/navigation logic and a native gzip loader but no dictionary or morphology data. The versioned gzip search index (`keys`, `forms`, `features`, `refs`, `aliases`, `previews`, `scopedPreviews`, statistics) is requested first; the independent ordered article array is requested only after the index has been verified, parsed and installed in the search engine. The same 34,119 source articles and all previous search data are preserved.

The initial form is interactive before the index is available. Search text and early Enter submissions survive initial loading. When the index is ready, complete result previews and grammar appear; only opening full articles can wait on the second file. A compact spinner and retry controls communicate both phases independently.

The assets use content-addressed paths, SHA-256 integrity verification, and Cache Storage (compressed bytes). Failed downloads can be retried, and corrupt cached files are replaced. A service worker caches the HTML shell separately for offline reloads after a successful initial visit. Browser storage may be unavailable, cleared or evicted. No separate decompression library is required: `DecompressionStream('gzip')` and Web Crypto are built into modern secure-context browsers.

## Build and tests

From the engineering workspace, run `python app_v1c3/build_web.py` to generate `web_v1c3/` from the exact previous `app_v1c2/runtime-data.json`. For the GitHub repository checkout, the build reconstructs the source data from the published gzip assets if the original runtime input is absent. Run `python src/build_web.py` in the repository to rebuild in place.

- `node --test src/search-tests.mjs src/navigation-tests.mjs` (34 original search/navigation tests)
- `node src/loading-tests.cjs` (6 asynchronous loading and integrity cases using a DOM/cache harness)
- `node src/sw-tests.cjs` (simulated service worker lifecycle, cached shell and offline navigation)

In the original engineering workspace substitute `app_v1c3/` for `src/`. These are nonvisual harness tests. Real-browser and Android installation testing still needed; this candidate does not include an explicit Android PWA install manifest/icon.
