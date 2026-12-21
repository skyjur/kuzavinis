# React migration plan

## Decision

The original migration adopted React and Vite with JavaScript and JSX for Kuzavinis's client-side UI; application modules have since moved to TypeScript. Keep the existing function-first core, CSS visual identity, native APIs and static GitHub Pages/PWA model. This is a presentation migration, not a feature or visual redesign.

React's established component ecosystem and conventions are attractive for AI-assisted development. This is a qualitative architectural choice, not a measured claim that AI produces better code with React than other frameworks.

No Next.js, Redux, class components, UI framework or Tailwind dependency is required. Add tooling or dependencies only after identifying a concrete need. React and React DOM are approved presentation dependencies; pin and lock the chosen supported versions when introducing the build.

## Implementation status

The homepage pilot was followed by the full presentation migration. All running app views are now JSX components, including the search dock, history and legal dialogs, result paths, dictionary articles, indexes, saved-word and print views, and installation help. The initial HTML is rendered at build time from the same component tree. The original HTML-to-DOM article renderer has been replaced by a React allowlist renderer that preserves safe reference and abbreviation handling without injecting source HTML.

The monolithic controller was then decomposed into ES modules; Vite now bundles the entire application import graph rather than concatenating classic scripts. `App.tsx` owns the React view model and `useResponsiveLayout.ts` owns viewport and resizer state with lifecycle-managed event listeners. `mountApp.tsx` remains a small synchronous bridge for existing scroll and focus behavior. The coordinator (`src/app/controller.ts`) owns query drafts, navigation transitions, and view orchestration; the independent services have explicit inputs and small interfaces. Browser storage and navigation remain ordinary testable JavaScript instead of React hooks because they also represent domain state and browser integration, not component-local concerns. Theme selection continues to use the existing CSS media query.

The source is now organized by feature, with associated UI, logic and state colocated. The app shell imports the search dock and history/navigation views; dictionary article list components are shared by indexes and saved words, and generic dialog behavior lives in `shared/dialog.ts`.

## Current structure

```text
src/
  app/
    App.tsx
    AppShell.tsx
    controller.ts
    loader.ts
    mountApp.tsx
    renderBoot.tsx
    useResponsiveLayout.ts
    vite.boot.config.mjs
  features/
    search/
    dictionary/
    indexes/
    word-lists/
    navigation/
    installation/
    home/
  shared/
    dialog.ts
  styles/
    index.css
    tokens.css
    base.css
    controls.css
    dialogs.css
    layout.css
  data/
  assets/
  build_web.py
  prepare_preview.py
  template.html
  sw.js
```

See the [source organization guide](README.md#source-organization) for feature ownership. The build hashes runtime sources recursively in the app, features, shared and styles directories. The independent classic PWA helper remains a generated compatibility artifact; dictionary data and static deployment paths are unchanged.

The CSS design system is now split into tokens, base, shared controls/dialogs, layout and colocated feature styles. Vite compiles the ordered CSS imports into a single content-versioned stylesheet; common button variants are shared React controls. See the [design system guide](README.md#design-system). Remaining work includes simplifying the synchronous view bridge where it improves state ownership and gradual ESLint/static checks. Keep dependency direction clear: feature modules must not import app composition, shared helpers must be feature-independent, and domain logic must remain usable without React. Do not move files solely for symmetry.

## Phases and acceptance criteria

1. **Standards.** Adopt [AGENTS.md](../AGENTS.md) rules for React, component composition, UI accessibility and styling. No runtime changes.
2. **Regression baseline.** Replace or repair the stale DOM loading harness with a maintained test approach that exercises current behavior. Keep the existing core unit tests. Introduce focused browser regression tests for loading, search and navigation, error/retry states, offline reload, word lists, grammar/alphabet indexes and core PWA flows as needed. Record bundle size and representative desktop/mobile screens in both themes.
3. **Build foundation and first component.** Install pinned React, React DOM and Vite with a committed lockfile; establish JSX and explicit ES modules. Integrate Vite with the existing canonical data preparation, deterministic build identity and generated `docs/` deployment. Use relative asset URLs so the same build works at the GitHub Pages project root and under `pr-N/`. Migrate one isolated, low-risk UI component as a working pilot with a clear DOM ownership boundary; leave the remaining workflow unchanged. Verify fresh install, stable rebuild, online and offline behavior, preview isolation and browser compatibility before expanding.
4. **Shared controls and state.** Establish reusable accessible buttons, inputs, dialogs, result rows and other controls using the existing CSS tokens and visual identity. Extract state and browser integration contracts only where necessary. Replace imperative rendering in reviewable functional slices.
5. **Search and articles.** Migrate search controls, result previews and article rendering. Preserve ordering, highlighting, contextual references, exact morphology and global search, keyboard interactions, loading indicators and safe original HTML handling.
6. **Indexes, word lists and navigation.** Migrate remaining views with the same persisted state, PWA install behavior, history, scroll restoration, deep links, original index counts and article readings.
7. **Finish.** Remove obsolete imperative UI and transitional bridges. Enforce the agreed React and TypeScript conventions with incremental static checking. ESLint is optional. Confirm all behavior and deployment tests, and measure transferred JS/CSS size and startup performance against the baseline. Explain any measurable regressions before release.

Each implementation phase should be split into cohesive PRs where useful. Keep main functional during migration. Do not retain both React and vanilla implementations of the same view except as a bounded transition; remove the obsolete implementation once the replacement is verified.

## Deployment and versioning requirements

- Preserve the root `VERSION` as the sole manually maintained SemVer version. Include canonical React sources, Vite configuration and dependency lockfile in deterministic build identity when they affect output. Never derive checked-in output from a Git branch, commit or timestamp.
- Preserve canonical dictionary assets, manifest integrity verification and independent data caches; do not change dictionary content or source rights during UI migration.
- Keep publishing generated files rather than executing untrusted PR code in the privileged Pages workflow. The current preview publisher rewrites clearly identifiable version/cache values and script URLs; adapt and test this contract with the Vite artifact shape instead of assuming minified output retains the old exact strings.
- Pre-cache all necessary generated scripts, chunks, styles, icons and HTML in a coherent shell. Keep online navigation and offline fallback consistent during upgrades, and preserve the separate preview cache/localStorage namespaces.
- Maintain GitHub Pages preview at its own relative path and preserve the main application URL and PWA storage identifiers.

## References

- [React: Add React to an Existing Project](https://react.dev/learn/add-react-to-an-existing-project)
- [Vite: Deploying a Static Site](https://vite.dev/guide/static-deploy.html)
