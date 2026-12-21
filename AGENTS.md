# Kuzavinis engineering guidelines

These rules apply to contributors and AI coding agents throughout this repository. Prefer readable, predictable and maintainable code over clever or concise code. Optimize for human comprehension first.

## Architecture

- Use React with Vite as the presentation stack, with TypeScript, JSX and native browser APIs. React and React DOM are approved runtime dependencies for the UI; keep the dictionary core dependency-free. The application presentation is React; the classic standalone PWA compatibility helper remains separately supported. Do not introduce additional frameworks or runtime libraries without a concrete reason and maintainer agreement.
- Use ES modules for new application logic, with named exports and explicit imports. Follow the existing build and module conventions; keep classic scripts where required by their documented integration contract.
- Organize modules by responsibility and domain, not by arbitrary file size. Colocate feature components and logic under `src/features/<feature>/`, application composition under `src/app/`, and genuinely domain-independent helpers under `src/shared/`. Features must not import app composition, and shared utilities must not import features. Use direct imports of focused modules; avoid circular imports, unnecessary barrel files and empty placeholder folders. Keep layout-wide styles under `src/styles/`. See the [source organization guide](src/README.md#source-organization).
- Prefer a functional core and an imperative shell: keep search, normalization, ranking, grammar and data transformations independent of DOM, network, storage and browser events.
- Keep effects at clear boundaries. Pass dependencies and state explicitly when practical. Avoid hidden mutable globals, shared mutable state and implicit initialization order.
- Prefer simple functions and plain data over classes by default. Use stateful factory functions or classes when an object genuinely needs identity, encapsulated state, resource ownership or lifecycle management. Choose the simplest option that makes the contract clear. Classes with only static methods are unnecessary; use module functions instead.
- Prefer composition over inheritance. Avoid base-class hierarchies, generic frameworks, service locators and speculative extensibility. Do not introduce abstractions merely to reduce a few lines of duplication.

## React UI and design system

- Write new UI as declarative JSX in functional components. Use PascalCase component names and explicit props. Do not construct application UI with `document.createElement`, `innerHTML`, HTML string concatenation or manual DOM mutation. The independently reusable classic PWA compatibility adapter may use native DOM APIs, but is not part of the application bundle.
- Keep dictionary search, grammar, reference resolution and data validation as ordinary TypeScript modules; never import React from the core. UI components consume the core through small, explicit interfaces.
- Keep state close to its owner. Derive search results and other computed UI values from state rather than keeping redundant copies synchronized. Use effects only for external synchronization, subscriptions, storage or browser APIs; clean up subscriptions and timers.
- Prefer local state and explicit props. Do not add a global state library, class components, Next.js or a router dependency without an approved need. Use stable domain IDs as keys for dynamic lists.
- Use named component functions, meaningful event handlers and small, focused components. Do not introduce hooks or memoization merely for uniformity; extract them when they have clear reusable responsibilities or measured value.
- Use the existing visual identity and [design system](src/README.md#design-system). Reuse color, spacing, typography, radius and control tokens from `src/styles/tokens.css`; prefer the shared native `Button` variants and dialog styles. Keep feature styles beside their components, add them to `src/styles/index.css`, and keep responsive overrides close to their owning rules. Avoid accumulating unrelated global overrides, unnecessary specificity, or hardcoded palette values. Prefer native controls and plain CSS; do not introduce Tailwind or a component library by default.
- Preserve accessible keyboard interaction, focus, semantic labels, responsive layouts and dark/light themes. Prefer native elements over custom controls where possible.
- Render normal values as JSX text. Original dictionary HTML may require a dedicated, reviewed rendering boundary that preserves the current sanitization and safe link handling. Do not pass untrusted HTML directly to `dangerouslySetInnerHTML`.
- Mount React at an explicitly owned boundary during migration. The old DOM code and React must not mutate the same subtree. Direct DOM access is allowed only for narrow browser integrations, focus, measurements or other operations that JSX cannot express cleanly.

The [React migration plan](src/REACT_MIGRATION.md) documents the phased adoption and required regression checks.

## JavaScript and TypeScript style

This is the project's own pragmatic, Airbnb-inspired style, not a requirement to install or conform to the full Airbnb ESLint configuration.

- Use descriptive English identifiers: `normalizedQuery`, `entryId`, `matchingEntries`. Short names are acceptable for conventional, local indices or universally understood variables.
- Use camelCase for functions and variables, PascalCase for classes, and UPPER_SNAKE_CASE for meaningful module-level constants. Prefer verb phrases for functions and `is`, `has` or `can` prefixes for booleans.
- Prefer named function declarations for substantial or reusable operations. Use arrow functions for short callbacks and local transformations. Do not force either syntax when the other communicates intent better.
- Use `const` by default, `let` when reassignment is needed, and avoid `var`. Declare one variable per declaration.
- Prefer strict equality (`===`, `!==`). Use explicit conversions when input types differ.
- Use braces for all control-flow blocks, including single-statement branches. Prefer early returns and straightforward control flow over deeply nested branches.
- Choose readable array methods or `for...of` loops based on the problem. Avoid nested ternaries, dense chained expressions and unnecessary point-free programming. Introduce named intermediate values when they clarify intent.
- Prefer pure functions and non-mutating transformations where practical. Local mutation is acceptable if clearer or needed for performance; make shared state changes explicit and intentional.
- Use meaningful named constants for domain-specific thresholds and flags. Avoid unnecessary constants for obvious literals.
- Handle expected errors and empty states explicitly. Do not silently swallow exceptions or use broad fallbacks to hide bugs.
- Use `async`/`await` for straightforward asynchronous workflows. Make concurrent operations and error ownership clear.
- Keep functions focused on one coherent task. Extract helpers when they improve readability, enable testing or reveal a meaningful abstraction, not just to reduce line count.

### Readability example

Prefer:

```js
export function searchHeadwords(entries, query) {
  const normalizedQuery = normalize(query);

  return entries.filter((entry) => {
    const normalizedWord = normalize(entry.word);
    return normalizedWord.startsWith(normalizedQuery);
  });
}
```

Avoid:

```js
const s = (e, q) => e.filter((x) => normalize(x.word).startsWith(normalize(q)));
```

These examples illustrate style, not a replacement for the existing search algorithm.

## Formatting and types

- Use the repository's existing Prettier configuration as the formatting authority: two-space indentation, single quotes, semicolons, trailing commas where supported, and a 100-character target line width.
- Use `npm ci` and `npm run format:check` to validate the currently configured files. Expand formatter coverage in dedicated, reviewable changes rather than reformatting unrelated code.
- Document non-obvious public data shapes, function contracts and return values with JSDoc. Prefer meaningful typedefs over duplicated structural annotations. Use comments to explain why, invariants and domain-specific constraints rather than narrating obvious code.
- New application code uses TypeScript (`.ts` and `.tsx`). The application compiler remains permissive (`strict: false`), with strict function types, bind/call/apply checks and unknown catch variables enabled. Core domain modules listed in `tsconfig.core.json` must pass full strict mode. Include new core modules in that check. Run `npm run typecheck` for both configurations and resolve errors without blanket suppressions or unnecessary explicit `any`. Prefer inferred local types and simple explicit domain contracts. Increase strictness in separate, reviewable steps. Keep the separately supported classic PWA helper, its shared guide, build configs, and test harnesses in JavaScript where appropriate. ESLint remains optional.
- Treat approximate complexity and size thresholds as review signals, not hard limits: consider simplifying functions over 40 lines, modules over 400 lines, deeply nested code or functions with many branches. Never introduce artificial fragmentation solely to satisfy a numerical target.

## Project constraints

- Edit canonical sources under `src/`; `docs/` contains generated deployment artifacts. Rebuild with `python src/build_web.py` when source changes affect the deployed app. Follow the versioning and build instructions in [src/README.md](src/README.md).
- Preserve the original dictionary text, data integrity, attribution and separate third-party rights notices. Do not modify dictionary data or asset versions during style-only changes.
- Preserve search semantics (including the deliberate absence of typo guessing), grammatical indexes, navigation, PWA behavior, offline loading and cache compatibility unless a behavior change is explicitly requested.
- Keep the UI independent from search and data processing where practical. Preserve existing Lithuanian interface terminology and accessibility.

## Workflow for humans and AI agents

1. Read the relevant source, tests and engineering notes before editing. Search for existing helpers and contracts before adding new ones.
2. Keep pull requests small, cohesive and reviewable. Separate formatting, behavior changes, architecture refactors and tooling changes. Do not rewrite unrelated modules.
3. Before replacing existing logic, identify its behavior and add or verify regression tests. Preserve public contracts unless a deliberate change is approved.
4. Test pure logic with focused unit tests and use the existing integration/harness tests for loading, navigation and offline behavior. For UI changes, verify the affected interaction in a real browser when available.
5. Run relevant existing tests, type checking and formatting checks; rebuild deployable outputs for runtime changes. Report the exact checks run, failures, and anything not verified. Documentation-only changes do not require a runtime rebuild.
6. Explain significant design decisions and trade-offs in the PR. Prefer deleting obsolete code over leaving competing implementations behind after a migration.
7. Do not merge a PR, publish a release or change production behavior without the maintainer's approval.

Apply the guidelines to new and modified code. Migrate legacy code in deliberate, separate PRs rather than mechanically enforcing every rule across the repository.
