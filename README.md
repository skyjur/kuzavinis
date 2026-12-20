# Kuzavinis

Responsive Latin–Lithuanian dictionary for desktop and Android browsers: headword search, inflected-form lookup, grammar annotations, reference chains and navigation history.

## v1c3 — candidate, not an approved v1 release

[Open the application](https://skyjur.github.io/kuzavinis/) when GitHub Pages is enabled. Configure GitHub Pages to publish `main` → `/docs` in repository Settings → Pages. The HTML is a small standalone **application shell**; data is fetched independently, in this order:

| Resource | Compressed download | Purpose |
| --- | ---: | --- |
| `docs/index.html` | about 69 KB uncompressed | UI, search engine, browser-native gzip loader |
| `docs/data/search-index-*.json.gz` | 1.83 MB | headwords, forms, grammar, reference paths and result previews |
| `docs/data/dictionary-*.json.gz` | 2.29 MB | full 34,119 original articles |

Search input accepts text immediately, and search results become available as soon as the index is installed. While articles are downloading, the search UI shows a small loading indicator; opening a word shows its heading and a loading state. The article fills in automatically. Both assets are verified and cached separately; the service worker caches the HTML shell. Subsequent visits can reuse the cache and work offline after an initial successful load if browser storage is retained. For manual local use, serve the deployment directory using `python -m http.server 8000 --directory docs` and open `http://localhost:8000/` (not a file:// URL).

Build sources and canonical runtime data are in `src/`; automated tests are in `tests/`. The `docs/` folder contains only generated deployment files. The repository build is `python src/build_web.py`. See [engineering notes](src/README.md) for reproduction. v1c2 remains available in Git history.

## Attribution

- **Kazimieras Kuzavinis**, *Lotynų–lietuvių kalbų žodynas* (2nd edition, 2007). Digital edition: © Vilniaus universitetas, 2009–2011. [Original VU dictionary page](https://www.flf.vu.lt/institutai/arksi/struktura/kfk/lotynu-lietuviu-kalbu-zodynas). The original rights notice remains in the application. This is an independent student project; it is not an official VU website.
- **UniMorph Latin** ([unimorph/lat](https://github.com/unimorph/lat)), sourced from English Wiktionary. Contributors: Kyle Gorman, Arya McCarthy, Ryan Cotterell, Khuyagbaatar Batsuren. The UniMorph data and derived UniMorph analyses/index mappings are available under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The app filters and aligns morphology with dictionary entries; automatic analyses can contain errors.

The dictionary's copyright is distinct from the application's original code and the UniMorph data licence.
