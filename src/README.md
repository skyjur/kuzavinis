# Kuzavinis engineering notes

The release baseline is set in the root `VERSION` file. Change it only for an intentional major/minor release or explicit baseline adjustment, not for individual PRs or refactors. The trusted Pages publisher runs `src/prepare_release.py` on the staged main application. It derives the production patch version from first-parent changes to `docs/build-info.json` since the last baseline bump. This counts each main app-changing merge once, skips data-only changes, and is stable on reruns. The published version is reflected in the HTML, app JavaScript, worker cache and published `build-info.json` without modifying the canonical Git files or dictionary files. The publisher requires full Git history. The build inserts the release label into the initial HTML and generated JavaScript, and derives a deterministic build ID from canonical application inputs (source, builder, assets, version and licence). `docs/build-info.json` records both values; the service-worker shell cache uses both. Dictionary data asset versions and their cache remain independent.

PR builds produce the same canonical files as main. The trusted Pages publisher runs `src/prepare_preview.py` on already-built preview files to add the development suffix and isolate shell caches/localStorage (dictionary file caches are shared). It recalculates the preview JS URL after rewriting the script. It does not execute code from PRs.

v1c4 adds the VU brand palette and linked FLF credit to the welcome screen while preserving the original layout, morphology colors, and responsive controls. The original Lithuanian RGB FLF logo is stored as src/assets/flf-logo.svg (converted from the faculty style guide PDF via pdftocairo -svg); the build copies it to docs/assets. It is displayed on white in both themes and cached by the service worker. This is an independent student project. The existing v1c3 data assets keep the same names/hashes to preserve caches.

The generated HTML contains the initial UI and attribution, but no embedded application JavaScript or stylesheet. Edit `src/features/` for feature UI and logic, `src/app/` for application composition, and `src/styles/index.css` for the stylesheet entry point; `template.html` contains only the document shell. Vite compiles the complete client module graph (entry `app/loader.ts`) into a production IIFE, and a separate build-time rendering entry generates the initial HTML from the same React components. The Python builder supplies the application version and writes the existing `docs/app.js` and Vite-compiled `docs/app.css`. This preserves the single script URL, content hash, preview transformation and offline shell. React owns the view model and application DOM; `src/app/controller.ts` coordinates query drafts, navigation transitions, scroll and view updates. Separate modules own explicit dictionary loading, global search, history, saved lists and article/index view models. The responsive layout hook owns viewport and sidebar state. The bundle includes React, React DOM and scheduler; Vite emits their notices into `docs/THIRD_PARTY_LICENSES.md`. None of these files contains dictionary or morphology data. On startup the app fetches the small deployment-specific dictionary manifest (or uses its cached copy offline), then checks the three versioned gzip data files in shared Cache Storage without requesting them over the network. A first visit, incomplete cache, or changed data asset requires an explicit download. The homepage shows the sum of their verified compressed sizes and streaming progress. The metadata, binary search index, and article array must all pass their integrity and version checks before search or browsing is enabled. Successfully validated files are cached individually, so retrying does not re-fetch them. The service worker installs only the application shell. The same 34,119 source articles and all previous search data are preserved.

The initial form is interactive before the index is available. Search text and early Enter submissions survive initial loading. When the index is ready, complete result previews and grammar appear; only opening full articles can wait on the second file. A compact spinner and retry controls communicate both phases independently.

The assets use content-addressed paths, SHA-256 integrity verification, and Cache Storage (compressed bytes). Failed downloads can be retried, and corrupt cached files are replaced. A service worker pre-caches the HTML, corresponding JavaScript and CSS, logo and installation assets as one shell. Navigation prefers the current online page; offline navigation falls back to the last successfully installed complete shell, never a partial online update. Browser storage may be unavailable, cleared or evicted. No separate decompression library is required: `DecompressionStream('gzip')` and Web Crypto are built into modern secure-context browsers.

## Source organization

Keep the UI, data transformations and feature-specific state together. The shell and bootstrap code coordinate features rather than own their implementations.

| Location | Responsibility |
| --- | --- |
| `src/app/` | App state, shell, controller, bootstrap, SSR entry and responsive layout |
| `src/features/search/` | Search algorithm, session, query dock and result previews |
| `src/features/dictionary/` | Progressive loading, grammar formatting, safe articles and reusable article rows |
| `src/features/indexes/` | Alphabetical and source-grammar indexes, browsing UI |
| `src/features/word-lists/` | Saved-word persistence, dialogs, reading and print views |
| `src/features/navigation/` | History, deep links, navigation state and controls |
| `src/features/installation/` | React install help, shared guide and standalone classic adapter |
| `src/features/home/` | Welcome and attribution dialogs |
| `src/shared/` | Domain-independent helpers used by multiple features |
| `src/styles/` | Design tokens, base styles, shared controls/dialogs, layout and ordered CSS entry point |

Features do not import app composition; shared utilities do not import features or app modules. Import the focused module directly when one feature needs another's domain API. Keep application-level wiring in the app directory. Do not introduce placeholder folders, barrel files or generic abstractions simply for symmetry. The dependency-free search, grammar and index modules remain independent of React. Canonical data, assets, service worker, build and deployment tools retain their existing locations.

## Design system

Plain CSS and native controls are the design system. The app preserves the original burgundy palette, serif dictionary typography and automatic dark theme. Use these sources instead of editing the generated stylesheet.

| Source | Purpose |
| --- | --- |
| `styles/tokens.css` | Theme colors, fonts, reusable spacing, type sizes, radii and control dimensions |
| `styles/base.css` | Browser defaults, focus/hidden/visually-hidden behavior |
| `styles/controls.css` | Shared compact, icon and full-width button variants and empty states |
| `styles/dialogs.css` | Common native dialog structure and appearance |
| `styles/layout.css` | App viewport, responsive panes and reading mode |
| `features/<feature>/styles.css` | Feature-specific styles and local responsive rules |
| `styles/index.css` | Explicit cascade order; imported by the application entry |

Use existing palette variables (`--surface`, `--ink`, `--muted`, `--accent`, `--line`, `--focus`) rather than new hardcoded colors. Use the 4px spacing scale (`--space-1` through `--space-8` where defined) and common `--text-*`, `--radius-*` tokens for new UI. Existing one-off sizes are retained when needed for visual compatibility; do not force unrelated measurements to become identical.

Prefer the native `Button` in `shared/Button.tsx` for general controls: `variant="compact"` (default), `variant="icon"` (supply an accessible name), or `variant="fullWidth"` for a wide retry/load-more action. Pass a feature class only when local layout requires it. Style a feature-specific control in its own stylesheet instead of inventing new global variants. Native dialogs keep shared appearance and accessible labels; keyboard focus must stay visible. The standalone PWA help intentionally retains its embedded style contract and uses the existing theme tokens as fallbacks.

Vite resolves the explicit CSS imports and emits one minified `app.css`; the Python builder versions those exact bytes and pre-caches the file with the app shell. There are no runtime CSS imports or new stylesheet requests.

## Build and tests

Application modules use TypeScript (`.ts` / `.tsx`), with Vite handling transpilation and `npm run typecheck` checking the source independently. The application-wide configuration remains permissive (`strict: false`) with stricter function and error checks. The core search, grammar, dictionary session, navigation and persisted-list modules use full strict mode via `tsconfig.core.json`. Both checks run in CI; extend strict coverage incrementally. Node's native type stripping runs the existing JavaScript unit tests against TypeScript core modules. The service worker, build configuration, standalone PWA adapter and its shared guide remain JavaScript for compatibility.

From the repository root, install pinned dependencies with `npm ci` (Node.js 22.18+ or 24 recommended).

- `python src/build_web.py --target app` builds only the app shell in `docs/`. It does not read, validate, regenerate or copy the dictionary files or their manifest.
- `python src/build_web.py --target data` validates the canonical manifests and gzip assets under `src/`, then publishes `docs/data/` and `docs/dictionary-manifest.json`. It does not require Node dependencies or rebuild the app.
- `python src/build_web.py` builds both targets, recreating the complete static site.

The dictionary manifest's schema version is the compatibility contract with the application. Compatible changes to dictionary files do not change the app build ID. Production and previews share verified dictionary contents using full SHA-256 cache keys, while manifest URLs, application shells and personal settings remain deployment-specific. The loader also reuses hash-verified files from previous URL-keyed caches. A schema-breaking change must coordinate both releases. GitHub Pages still publishes one complete snapshot containing both sets of files.

To introduce a new full runtime JSON input, use `python src/build_web.py --target data --runtime /path/to/runtime-data.json` (the corresponding binary search index must also be regenerated).

- `npm ci` — install pinned runtime dependencies and development tooling.
- `npm run format:check` — check the configured source and test files.
- `npm run typecheck` — run application-wide and strict core checks.
- `npm run test:unit` — search, grammar, navigation, deployment integrity, service worker and install helper tests.
- `npx playwright install chromium` — install the browser once (`--with-deps` on Linux CI).
- `npm run test:browser` — exercise the built app in Chromium at desktop and mobile viewport sizes. Playwright starts and stops a local HTTP server that stages the production build and a transformed PR preview in a temporary directory; each case uses a fresh browser context.

The browser suite covers loading and retry, search, article navigation, indexes, saved words, cached-data recovery, offline reload, preview version/cache isolation, native install-prompt handling, list printing and editing, keyboard abbreviation tooltips, persisted sidebar width and responsive navigation order, and screenshots in both color schemes. Screenshots and failure traces are recorded under `test-results/` and uploaded by PR validation. These are representative viewport checks, not physical-device installation or cross-browser coverage. The PWA manifest now configures standalone installation, 192/512 px icons, a maskable Android icon and Apple touch icon; installation on physical devices remains to be verified. The optional generate_icons.py reproduces the original icons using Pillow; standard builds copy the existing PNGs and manifest.

## Reusable PWA installation help

The app uses the React `InstallHelp.tsx` component, with shared platform detection, guide text, options and styles in `features/installation/pwa-guide.mjs`. For other websites, the build still generates `docs/pwa-install.js`, a standalone MIT-licensed classic JavaScript module from the shared guide and the compatibility adapter in `src/features/installation/pwa-install.js`. The standalone renderer is not included in the app bundle. It does not create a manifest or service worker; those remain the host application's responsibility.

```html
<button type="button" data-pwa-install aria-haspopup="dialog">Install app</button>
<script src="pwa-install.js"></script>
<script>
  PwaInstall.init();
</script>
```

Initialize once after the body exists and before the browser delivers its install event. By default the module recognizes `[data-pwa-install]` buttons, including dynamically created ones. Set `triggerSelector` to an existing selector and optionally `locale: 'lt'` or `locale: 'en'` to override browser language detection. `PwaInstall.init()` returns a controller with `open()`, `isInstalled()` and `environment`. `PwaInstall.detectEnvironment(navigator)` returns OS, browser, language, supported locale and suggested guide. Language preferences automatically select Lithuanian or English (English fallback); browser and OS detection is best effort. Users can separately change the operating system, browser and language in three dropdowns; the browser choices adapt to the selected OS. The native prompt appears only if the browser supplies it. Inline schematic graphics are not browser screenshots, and labels can vary by version or language.

The dialog inherits the host theme; override CSS properties `--pwa-surface`, `--pwa-text`, `--pwa-border`, `--pwa-accent`, `--pwa-accent-text` and `--pwa-muted` as desired. Kuzavinis bundles only the React installation help and shared guide into its generated offline `app.js`.

Run `node --test tests/pwa-install-tests.cjs` to check detection and installation flow.

## Latin grammatical terminology

`features/dictionary/grammar.ts` formats UniMorph features, dictionary reference tags and precomputed preview labels in Latin. Compound tense codes are rendered as imperfectum, perfectum, plusquamperfectum and futurum exactum. Original dictionary article text, source abbreviations and the canonical search/index assets are unchanged. Run `node --test tests/grammar-tests.mjs` to validate all indexed grammatical labels and features.

## Alphabetical index

The search field always searches the full dictionary, including from alphabetical and grammatical index pages. Opening a search result or submitting a query creates an ordinary global search history entry; Back restores the index.

`features/indexes/alphabet.ts` groups all original headwords by accent-insensitive letter prefixes without folding J into I or using generated morphological forms. More than 100 entries are divided into non-empty next-letter groups, with exact-prefix headwords shown separately. Breadcrumbs and the Up control navigate hierarchy; history preserves the chosen prefix and scrolling. Tested by `node --test tests/alphabet-tests.mjs`.

## Original grammatical labels

`features/indexes/source-grammar.ts` scans the original dictionary article HTML for existing Latin grammar abbreviation titles. It excludes general abbreviations et ceteri and scilicet, deduplicates by article, and keeps source terms verbatim. Counts describe articles containing the label (including in usage examples), not inferred headword morphology. No UniMorph forms or features are used here. Large groups reuse the alphabet index. Run `node --test tests/source-grammar-tests.mjs`.

The index reading view renders the original article HTML through the existing safe article renderer. It uses a full-width reading column and batches of 20 articles; internal links open individual articles and Back restores the index level, page size and scroll.

## Pre-React shell size baseline

Build `0e9038ffe385860e` (release `v0.1.0`), excluding dictionary data and static images:

| Artifact | Raw bytes | Gzip bytes |
| --- | ---: | ---: |
| HTML | 12,060 | 3,853 |
| JavaScript | 90,013 | 28,001 |
| CSS | 25,682 | 6,358 |
| Service worker | 3,043 | 1,204 |

Gzip figures use Python's `gzip.compress(..., mtime=0)` defaults; actual network transfer depends on server compression.

The first React homepage build (`813859faffc90591`) has 308,701 raw JavaScript bytes
(95,165 gzip bytes), up from 90,013 (28,001 gzip). React adds approximately
67 KB compressed during the transition; the original dictionary files and CSS are
unchanged. All eight desktop/mobile light/dark screenshots matched the pre-React
baseline pixel-for-pixel in the local Chromium environment.

The full React presentation build (`49e8c314543f1025`) has 317,095 raw JavaScript bytes (96,400 gzip bytes). The dictionary assets and CSS are unchanged.

The controller decomposition build (`5b28220df932c149`) has 292,733 raw JavaScript bytes (92,120 gzip bytes using `gzip -n`). It has no new runtime dependencies or data/CSS changes.

The feature organization build (`e86a562d1ebca517`) has 292,930 raw JavaScript bytes (92,129 gzip bytes using `gzip -n`); the stylesheet and standalone PWA helper are byte-identical.

The design-system build (`aa0eda9c81e5de61`) emits 21,947 raw CSS bytes (5,391 gzip bytes using `gzip -n`), down from 25,682 (6,378 gzip). JavaScript remains about 293 KB raw. The original theme, dictionary data and standalone PWA helper remain unchanged.


## Binary search data

The locked `asset-manifest.json` and original source JSON blobs remain the
pipeline's canonical input. The application uses `search-asset-manifest.json`:
a KZIX binary search asset, compact JSON article metadata (keys, previews,
aliases, original references), and the unchanged original dictionary text.
The app loads metadata and binary in parallel, validates hashes and dictionary
identity, then loads text progressively. No legacy JSON forms/features are
published. See [KZIX](../morphology/BINARY_INDEX.md) and
[the pipeline](../morphology/README.md). To update runtime assets, run stages
10 and 11 with `11_prepare_web_assets.py --install`, then build as usual.

### Lexical objects and homonyms

The Python dictionary extractor writes `objects.jsonl.gz` in stage 01.
The object identity is the original article ID plus its article-local object ID
(`0` for a single-entry article, a unique original number, or a section ID).
Object metadata retains the printed spelling, heading, source annotation titles,
anchor text and bold-node ordinal, and scope-specific preview. The original
article text and article IDs are unchanged. Stage 11 uses the same extractor
to compile the multi-object groups into the `homonyms` metadata field.
Numbered translation senses are not separate lexical objects. Numbering that
restarts within a name group is preserved, but never treated as an unambiguous
reference target. Unnumbered previews are source excerpts, not generated translations.

Regenerate just the metadata without rebuilding the morphology index:

```sh
python morphology/pipeline/01_extract_kuzavinis.py
python morphology/pipeline/11_prepare_web_assets.py --metadata-only --install
python src/build_web.py --target data
```

KZIX v2 stores a 16-bit object ordinal directly in every analysis posting:
zero is article-level/unresolved; positive ordinals identify objects in source
order (the sole object of an unsplit article is ordinal 1). The binary header
binds that order to the dictionary metadata via an additional SHA-256 identity.
Exact headwords remain article-level, with independent lexical objects displayed
from metadata. Morphological evidence is attached only to its encoded object;
the consumer never infers a homonym from grammar or HTML.

Stage 06 assigns the nullable object ID to each source evidence record. Stage 07
retains that ID in SQLite; stage 10 groups evidence by article, form, grammar and
object, keeping source masks and frequencies separate. UniMorph is the first
audited source for multi-object articles: unique compatible POS plus exact source
spelling, or a reviewed mapping checked against source genitives. Other sources
and indistinguishable UniMorph lexemes remain unassigned.

For the initial v1→v2 migration of the existing binary, with the exact source
snapshot from the lock present in `data/00_sources/unimorph.tsv`:

```sh
python morphology/pipeline/11_prepare_web_assets.py --upgrade-legacy --install
python src/build_web.py --target data
python src/build_web.py --target app
```

Later complete builds use stages 06–11 directly. The new reader can still open
v1 data (no object-level morphology); an older v1-only app needs to update before
opening the new data.
