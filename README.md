# Kuzavinis

ZodynasApp is a responsive Latin–Lithuanian dictionary application with headword search, inflected-form lookup, dictionary reference navigation, and desktop/mobile layouts.

## Candidate v1c2

The current development candidate is v1c2, not the approved v1 release. `index.html` loads the original self-contained HTML from losslessly compressed assets in `data/`. The loader checks SHA-256 integrity before opening the original HTML. The original interface and dictionary data are unchanged.

The hosted candidate requires a modern browser with gzip DecompressionStream and Web Crypto support; a new online visit requires network access. The original standalone HTML can be reconstructed for offline use:

```sh
cat data/v1c2-*.bin | gzip -d > ZodynasApp-v1c2.html
```

## Attribution

- **Kazimieras Kuzavinis**, *Lotynų–lietuvių kalbų žodynas* (2nd edition, 2007). Digital edition: © Vilniaus universitetas, 2009–2011. [Original VU dictionary page](https://www.flf.vu.lt/institutai/arksi/struktura/kfk/lotynu-lietuviu-kalbu-zodynas). The original rights notice remains in the application. This is an independent student project; it is not an official VU website.
- **UniMorph Latin** ([unimorph/lat](https://github.com/unimorph/lat)), sourced from English Wiktionary. Contributors: Kyle Gorman, Arya McCarthy, Ryan Cotterell, Khuyagbaatar Batsuren. The UniMorph data and derived UniMorph analyses/index mappings are available under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The app filters and aligns morphology with dictionary entries; automatic analyses can contain errors.

The dictionary's copyright is distinct from the application's original code and the UniMorph data licence.
