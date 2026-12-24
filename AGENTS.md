# Kuzavinis engineering guidelines

Rules for contributors and AI coding agents. Prefer readable, predictable, maintainable code.

## Repo map

- `src/app/` — App composition, shell, loader, controller (`controller.ts`), mount/boot entry points.
- `src/features/` — Domain features (components, logic, colocated CSS): `dictionary/`, `home/`, `indexes/`, `installation/`, `navigation/`, `search/`, `word-lists/`.
- `src/shared/` — Domain-independent UI/helpers (`Button.tsx`, `dialog.ts`).
- `src/styles/` — Design tokens (`tokens.css`), layout-wide styles, `index.css` import entry.
- `src/data/` — Compressed dictionary data and search indexes (do not modify for UI/style changes).
- `docs/` — **Generated and gitignored** deployment output (`docs/app.js`, etc.), built locally via `python3 src/build_web.py` and in CI. Do not commit or edit it directly; it is excluded from ripgrep via `.rgignore`.
- `morphology/` — Offline morphology & binary index pipeline (`BINARY_INDEX.md`, `README.md`).
- `tests/` — Node unit tests (`tests/*.mjs`, `tests/*.cjs`) and Playwright browser tests (`tests/browser/`).
- `tsconfig.core.json` — Strict-mode core domain modules.

See [src/README.md](src/README.md) for architecture/build/design-system details and [src/REACT_MIGRATION.md](src/REACT_MIGRATION.md) for migration context.

## Commands

- Install: `npm ci`
- All fast checks: `npm run verify` (runs `format:check`, `typecheck`, `test:unit`)
- Targeted checks: `npm run format:check`, `npm run typecheck`, `npm run test:unit`, `node --test tests/<file>.mjs`
- Browser tests: `npm run test:browser` (Playwright)
- Rebuild deployed output (once after runtime changes, not on doc-only edits):
  - App only (fast): `python3 src/build_web.py --target app` (use `python` if that is what your shell provides)
  - Full rebuild: `python3 src/build_web.py`
  - Data only: `python3 src/build_web.py --target data`

## Architecture & UI

- Stack: React + Vite + TypeScript/JSX + native browser APIs + plain CSS. Do not add frameworks, state/router/UI libraries, Tailwind, or runtime dependencies without maintainer approval.
- Keep the dictionary core (`tsconfig.core.json` modules) dependency-free and React-free. Prefer functional core / imperative shell; keep effects at clear boundaries.
- Module boundaries: features must not import `src/app/`; `src/shared/` must not import features. Use ES modules, named exports, direct imports (no circular imports or unnecessary barrels).
- Write UI as declarative JSX functional components with PascalCase names, explicit props, local state, and stable domain-ID keys. No `document.createElement`, `innerHTML`, or manual DOM mutation in app UI (`src/features/installation/pwa-install.js` is the separately supported classic standalone adapter).
- Render normal text as JSX text; never pass untrusted HTML directly to `dangerouslySetInnerHTML`. Original dictionary HTML requires a dedicated, reviewed sanitization/link-handling boundary.
- Reuse tokens from `src/styles/tokens.css`, shared `Button` variants, and dialog styles. Keep feature CSS beside components and register it in `src/styles/index.css`. Preserve keyboard access, focus, semantic labels, responsive layouts, and dark/light themes.
- Prefer simple functions and plain data over classes (use classes/factories only for genuine identity, resource ownership, or lifecycle).

## Conventions & types

- Prettier is the formatting authority (2 spaces, single quotes, semicolons, trailing commas, 100-char line width). Expand formatter coverage (`.prettierignore` / `package.json`) in dedicated changes rather than reformatting unrelated files.
- New app code uses `.ts`/`.tsx`. `tsconfig.json` is permissive (`strict: false` with `strictFunctionTypes`, `strictBindCallApply`, `useUnknownInCatchVariables`). Core modules in `tsconfig.core.json` must pass full `strict: true` — add new core modules there. Avoid blanket suppressions and unnecessary explicit `any`.
- Keep classic scripts/configs/harnesses in JS where appropriate. Document non-obvious public contracts with JSDoc; comment *why* and invariants, not obvious code.

## Project constraints

- Edit canonical sources under `src/`, never `docs/`. Rebuild `docs/` when runtime/deployed behavior changes.
- Preserve dictionary text, data integrity, attribution, third-party license notices, search semantics (no typo guessing), grammatical indexes, navigation, PWA/offline loading, cache compatibility, and Lithuanian UI terminology unless explicitly asked to change them.
- Do not modify dictionary data or asset versions during style-only changes.

## Workflow

1. Read relevant source, tests, and existing helpers before editing.
2. Keep PRs small and cohesive; separate formatting, behavior, refactors, and tooling.
3. Preserve public contracts and add/verify regression tests before replacing existing logic.
4. Run `npm run verify` (and `npm run test:browser` / real-browser checks for UI changes when available). Report exact checks run, failures, and anything unverified.
5. Rebuild `docs/` once at the end for runtime changes (skip for docs-only changes).
6. Do not merge PRs, publish releases, or change production behavior without maintainer approval.
