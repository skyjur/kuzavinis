# Kuzavinis

Responsive Latin–Lithuanian dictionary for desktop and Android browsers: headword search, inflected-form lookup, grammar annotations, reference chains and navigation history.

## Development status

The production application version automatically advances after app-changing merges into main. [VERSION](VERSION) sets the manually maintained SemVer baseline. A separate deterministic build identifier distinguishes application builds. Published PR previews display a development suffix (for example, `v0.1.1-dev.a7f3b2c1`).

The application shell now uses separate, versioned JavaScript and stylesheet resources instead of embedding both in HTML. The service worker pre-caches the complete shell for offline use.

Search now uses a single precomputed [KZIX binary prefix index](morphology/BINARY_INDEX.md) for original headwords and inflected forms, with historical frequency ranking and original dictionary reference expansion. Substring and typo guessing are deliberately absent. The browser does not download the legacy JSON form map. The original article and preview data remain unchanged.

Reference-only articles now expand subsequent reference-only targets inline, with cycle and duplicate protection.

Compact search hides redundant unambiguous redirect results while retaining independent morphological matches. Result badges are removed.

The faculty logo appears above the dictionary title on the welcome screen, with the redundant digital-edition source label removed.

Both indexes now display full original articles in reading order, all entries of the selected group at once, with internal cross-references and abbreviation tooltips. Normal search remains compact.

The original grammatical index groups actual Latin grammatical labels with their original Lithuanian glosses, independently of UniMorph. Nouns can be browsed together or by gender using source-derived heading and sense annotations. Exact label counts describe articles containing that label; group counts are unique articles.

Browse original headwords using the hierarchical alphabetical index; groups over 100 entries subdivide by the next letter. Breadcrumbs and the Up button return to higher levels, and navigation history restores the selected group and scroll position.

Renamed the application and project to Kuzavinis. The existing GitHub repository, public URL, and PWA storage identifiers are retained for continuity.

Homepage focused on the dictionary, illustrated PWA installation help, Latin grammar labels, direct reference articles, and simplified search results.

[Open the application](https://skyjur.github.io/kuzavinis/) when GitHub Pages is enabled. Configure GitHub Pages to publish `main` → `/docs` in repository Settings → Pages. The **application shell** consists of HTML, CSS and JavaScript; dictionary data is fetched independently, in this order:

| Resource | Compressed download | Purpose |
| --- | ---: | --- |
| `docs/index.html` | about 12 KB uncompressed | HTML shell and boot UI |
| `docs/app.css` | about 22 KB uncompressed | Application styles |
| `docs/app.js` | about 293 KB uncompressed | React UI, search engine, browser-native gzip loader |
| `docs/data/search-index-*.json.gz` | 1.83 MB | headwords, forms, grammar, reference paths and result previews |
| `docs/data/dictionary-*.json.gz` | 2.29 MB | full 34,119 original articles |

Search input accepts text immediately, and search results become available as soon as the index is installed. While articles are downloading, the search UI shows a small loading indicator; opening a word shows its heading and a loading state. The article fills in automatically. Both assets are verified and cached separately; the service worker caches the HTML shell, matching CSS and JavaScript, and faculty logo. Subsequent visits can reuse the cache and work offline after an initial successful load if browser storage is retained. For manual local use, serve the deployment directory using `python -m http.server 8000 --directory docs` and open `http://localhost:8000/` (not a file:// URL).

Build sources and canonical runtime data are in `src/`; automated tests are in `tests/`. The `docs/` folder contains only generated deployment files. Install dependencies with `npm ci` (Node.js 22.18+ or 24 recommended), then build with `python src/build_web.py`. See [engineering notes](src/README.md) for reproduction. v1c2, v1c3 and v1c4 remain available in Git history. v1c4 adopts the burgundy/grey [VU visual identity palette](https://www.vu.lt/en/vu-brand-style-guidelines), with the original Lithuanian Faculty of Philology logo on the welcome screen, linked to the original dictionary page. The logo is from the [official FLF style guide](https://www.flf.vu.lt/apie-fakulteta/stiliaus-knyga) ([RGB PDF](https://www.flf.vu.lt/dokumentai/_dokumentai/FLF.pdf)), converted to SVG without redrawing or recoloring; its presence identifies the dictionary source, not institutional endorsement. The data assets are unchanged from v1c3, so existing data caches can be reused.

## Versioning

The root `VERSION` file sets the release baseline (`MAJOR.MINOR.PATCH`, without a `v` prefix). Production publication automatically adds one to the patch number for each main first-parent commit that changes `docs/build-info.json` after the last explicit baseline bump. Dictionary-only, documentation-only and repeated publication runs do not advance the version. A deliberate major/minor release resets the baseline; no automated commits or tags are created.

The build computes a deterministic source fingerprint and writes `docs/build-info.json`. The trusted Pages publisher assigns the derived production version and updates the HTML, JavaScript hash, service-worker cache identity and published build metadata consistently. Canonical files in Git contain the baseline; published `build-info.json` contains the effective version. PR previews use a baseline plus `-dev.<short-build-id>` suffix and do not consume release numbers. The same source checkout always builds identical canonical files regardless of branch, commit or time. The PWA shell cache includes the full build ID, so application updates invalidate it even when the release number stays the same. Dictionary asset hashes and storage are independent. Use `python src/build_web.py --target app` for app-only updates or `--target data` for dictionary-only updates; the default builds both. Production and same-origin previews reuse verified dictionary files by content hash, but maintain independent application shells and personal settings.

## Developer checks

Same-repository PR previews are published after the dedicated `PR preview build` workflow verifies that the committed `docs/` output is reproducible and that its JavaScript parses. The full `PR validation` workflow runs independently, including formatting, TypeScript, unit and browser regression checks. A usable preview is not an approval to merge; wait for full validation and maintainer approval. The privileged Pages publisher only archives verified deployment files and does not execute PR code.

CI runs Playwright against the Google Chrome browser already installed on the Ubuntu runner, avoiding a separate Chromium installation. Local tests continue to use Playwright's default Chromium unless `PLAYWRIGHT_BROWSER_CHANNEL` or the existing `CHROMIUM_EXECUTABLE_PATH` override is set. The CI browser version follows the runner image rather than the pinned Playwright browser version.

Run `npm run typecheck` for both the application-wide TypeScript check and the strict core module check. Vite still emits ordinary JavaScript for deployment. Type safety will be tightened incrementally.

Follow the [engineering and TypeScript coding guidelines](AGENTS.md) for all contributions, including AI-assisted changes. The approved target presentation stack is React + TypeScript + Vite with a small custom design system; all application views, including the initial loading screen, use React components. React owns the view model and responsive layout state; focused plain JavaScript services own dictionary loading, search sessions, storage and browser navigation. Feature-specific components and logic are colocated under `src/features/`; application composition lives in `src/app/`. The application controller coordinates their interactions. See the [source organization guide](src/README.md#source-organization) and [design system](src/README.md#design-system). See the [React migration plan](src/REACT_MIGRATION.md) for scope and acceptance criteria.

Run `npm ci` to install the pinned React runtime and development tools, then `npm run format` to format configured source and test files. Use `npm run format:check` to verify the same files locally; PR validation runs this check automatically. Other modules will be migrated in separate changes. The dictionary core remains dependency-free; React is bundled locally with its [third-party licence notices](docs/THIRD_PARTY_LICENSES.md).

## Install as an app

Open the [live application](https://skyjur.github.io/kuzavinis/) in a supported browser. Tap **Įdiegti programėlę** on the welcome screen for illustrated installation instructions automatically matched to your browser, device and preferred language (Lithuanian or English). If the browser provides a native installation prompt, the dialog also offers an Install now button. You can manually change operating system, browser or language using separate dropdowns. The reusable module is documented in [src/README.md](src/README.md#reusable-pwa-installation-help). On Android Chrome, you can also use the browser menu → Install app (or Add to Home screen). On iOS Safari, use Share → Add to Home Screen. The PWA uses standalone mode with its own book icon, without reusing the VU logo as the application icon. Once the search index, article metadata and dictionary downloads finish, it can work offline subject to available browser storage.

## Licence and attribution

The original Kuzavinis software code and original software documentation were developed with AI assistance and are released under the [MIT License](LICENSE), © 2026 Kuzavinis contributors, to the extent that the contributors hold applicable rights. This licence does not apply to the dictionary content, morphological source data or derived data, VU/FLF logo or other third-party rights. The full MIT text and separate rights notices are available offline in the welcome-screen copyright and licensing dialog.

- **Kazimieras Kuzavinis**, *Lotynų–lietuvių kalbų žodynas* (2nd edition, 2007). Digital edition: © Vilniaus universitetas, 2009–2011. [Original VU dictionary page](https://www.flf.vu.lt/institutai/arksi/struktura/kfk/lotynu-lietuviu-kalbu-zodynas). The original rights notice remains in the application. This is an independent student project; it is not an official VU website.
- **UniMorph Latin** ([unimorph/lat](https://github.com/unimorph/lat)), sourced from English Wiktionary. Contributors: Kyle Gorman, Arya McCarthy, Ryan Cotterell, Khuyagbaatar Batsuren. The UniMorph data and derived UniMorph analyses/index mappings are available under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The app filters and aligns morphology with dictionary entries; automatic analyses can contain errors.

The dictionary's copyright is distinct from the application's original code and the morphological source licences. See [morphology source attribution](src/MORPHOLOGY_SOURCES.md) for every source and version.
