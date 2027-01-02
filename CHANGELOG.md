# Changelog

All notable changes to `@samirdamle/pure-parser` are documented in this file.
This project follows [Semantic Versioning](https://semver.org/).

## [0.5.0] - 2027-01-01

### Breaking Changes
- Renamed all API functions to match the **Pure Parse** library name:
  - `parsePureFn` → `pureParseFn`, `parsePureHtml` → `pureParseHtml`, `parsePureCss` → `pureParseCss`, `parsePureUi` → `pureParseUi`, `parsePureStyleSheet` → `pureParseStyleSheet`
  - `inspectPureFn` → `pureInspectFn`, `inspectPureHtml` → `pureInspectHtml`, `inspectPureCss` → `pureInspectCss`, `inspectPureUi` → `pureInspectUi`
  - `compilePureFn` → `pureCompileFn`
  - `safeParsePure*` → `safePureParse*`, `safeCompilePureFn` → `safePureCompileFn`
- Unified HTML input length limit with JS and CSS: replaced `PureHtmlOptions.maxLength` with `PureHtmlOptions.limits.maxCodeLength` (default `200_000`). Added `PureHtmlLimits` and `DEFAULT_PURE_HTML_LIMITS`.

### Added
- Non-throwing `PureParseResult<T>` helpers across all entry points: `safePureParseFn`, `safePureCompileFn`, `safePureParseHtml`, `safePureParseCss`, and `safePureParseUi` (plus `pureParser.safe*` methods).
- Named immutable policy presets and override helpers: `HTML_POLICY_PRESETS` (`strict`, `markdown`, `card`, `email`) + `createHtmlPolicy`, and `CSS_POLICY_PRESETS` (`strict`, `card`, `email`) + `createCssPolicy`.
- Re-exported `PureParseError`, `PureParseErrorCode`, `PureParseResult`, and `SourceLocation` from `/fn`, `/html`, and `/css` subpath entry points (matching root class identity).
- Added HTML DOM DoS caps: `PureHtmlLimits.maxDepth` (default `32`) and `PureHtmlLimits.maxNodes` (default `1_000`) with void-tag tracking (`#91`).
- Added `allowedHosts` hostname allowlist (exact and `*.domain` wildcards) to `PureHtmlOptions` and `PureCssOptions` via shared zero-dependency `src/url-hosts.ts` (`#92`).
- Added CSS DoS caps: `PureCssLimits.maxOutputLength` (default `100_000`) and `PureCssLimits.maxSelectorComplexity` (default `16`, linear-time counter) (`#93`).
- Added JS DoS caps: `PureFnLimits.maxNodes` (default `1_000`) and `PureFnLimits.maxTimeoutMs` (default `50`), isolated in AST cache keys (`#94`).
- Added `PureFnOptions.allowedNamespaces` (with cache-key isolation) and `PureFnOptions.allowNonFinite` (default `false`) (`#95`).
- `npm run verify:pkg` (`publint && attw --pack . --profile node16`) wired into CI and `prepublishOnly`.
- `.github/workflows/release.yml` for tag-triggered (`v*`) npm publishing with `--provenance --access public` on Node 24.
- `.github/workflows/codeql.yml` for weekly and PR CodeQL `security-extended` scans.
- `CODE_OF_CONDUCT.md`, `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md`, `examples/pure-parser-react-ssr.ts`, and `examples/pure-parser-edge-worker.ts`.
- `tsconfig.site.json` (`npm run typecheck:site`) and `test/site-explain.test.ts`.

### Changed
- Redesigned the GitHub Pages demo (`site/`) with direct developer copy, `{ 👌 }` dark/bordered logo and matching inline SVG favicon, mobile-wrapping topbar nav, clean tab labels, solid primary active tab and `Quick start` buttons, grouped `Safe code:` / `Risky code:` examples, green `✓ Cleaned up` badges, plain-English removal notes, theme-synced preview iframes, muted stripped `<a>` styling, live *Use this in your app* code snippet, comparison table, and 3-step quick start.
- Aligned `README.md` intro with the live demo headline and bullets.

### Fixed
- Fixed `package.json` `exports` to use separate `import` (`*.d.ts` + `*.js`) and `require` (`*.d.cts` + `*.cjs`) conditions across `.`, `/fn`, `/html`, and `/css` (eliminating `Masquerading as ESM` errors in `publint` and `attw`).
- Fixed missing `favicon.ico` 404 console error on GitHub Pages.
- Fixed ReDoS regex in `src/css/selector.ts` `validateScopeSelector` and `site/src/highlight.ts` template literal tokenizer.
- Replaced `innerHTML` with DOM fragment rendering (`buildHighlightFragment`) for live code highlighting in `site/src/main.ts`.

## [0.4.2] - 2026-12-26

### Added
- Playground `Copy` buttons on output panels (JS JSON, Sanitized HTML, Sanitized CSS, Combined UI data/CSS) and `Cmd/Ctrl + Enter` run shortcut.
- `scripts/verify-pack.mjs` (`npm run verify:pack`) in CI confirming only package files ship in the npm tarball (handles both npm v10/11 array and v12 object JSON formats).
- `site/src/**/*.ts` added to `biome.json`.
- `examples/pure-parser-llm-guardrail.ts` showing `compilePureFn`, `createPureFnCache`, runtime input/output validation, and `inspectPureUi`.

### Changed
- Moved the playground `Run & Inspect` button below the input code block.

### Fixed
- Widened `ClassAllowlist`, `CssClassAllowlist`, and `SharedClassAllowlist` to accept `readonly string[]` so `as const` policy objects typecheck cleanly.

## [0.4.1] - 2026-12-26

### Added
- Interactive GitHub Pages playground (`site/`) live at https://samirdamle.github.io/pure-parser/ with 4 tabs (`/fn`, `/html`, `/css`, `parsePureUi`), exploit presets, sandboxed `<iframe sandbox="">` previews, dark/light themes, shareable `#s=...` URL hash state (`Share Link`), and zero-dependency JS/JSON/HTML/CSS syntax highlighting.
- `createDomPurifyConfig(options?)` in `@samirdamle/pure-parser/html` for policy-aligned browser-only `DOMPurify` usage (blocking protocol-relative `//` URLs).
- `benchmarks/fn-bench.mjs` and `npm run bench` to measure cached vs uncached `compilePureFn` and AST evaluation throughput.
- Weekly scheduled `.github/workflows/ts7-compat.yml` workflow and `npm run build:site` check in `.github/workflows/ci.yml`.

## [0.4.0] - 2026-12-26

### Added
- `compilePureFn` returning `{ fn, report }` and `createPureFnCache({ maxEntries })` bounded LRU AST cache in `@samirdamle/pure-parser/fn`.
- Strict CSP / isolated VM runtime smoke test (`test/runtime-csp.test.ts`) running `dist/fn.cjs` with `codeGeneration: { strings: false, wasm: false }`.
- Entry points and bundle-size matrix in `README.md`.
- Non-blocking `ts7-compat` CI job in `.github/workflows/ci.yml` to track TypeScript 7 compatibility with `tsup`.

## [0.3.0] - 2026-12-26

### Added
- `@samirdamle/pure-parser/css` entry point with `parsePureCss`, `inspectPureCss`, `parsePureStyleSheet`, `PRESENTATION_CSS_PROPERTIES`, and `DEFAULT_PURE_CSS_LIMITS` (ADR 0003).
- `parsePureUi` and `inspectPureUi` combined helpers with shared `allowClasses`, `scope`, and `strict` policy across HTML, CSS, and JS.
- `"UNSAFE_CSS"` error code in `PureParseErrorCode`.
- Support for default parameters and destructuring defaults (`AssignmentPattern`) in `parsePureFn`.
- Support for rest parameters and rest destructuring (`RestElement`) in arrays, objects, and arrow function parameters with blocked-key and resource-limit enforcement.
- `inspectPureFn(code, options?)` returning `{ params, usedNamespaces, usedMethods, usesRandom, astDepth, nodeCount }`.
- `fast-check` property-based and fuzzing tests for `parsePureFn`, `parsePureHtml`/`inspectPureHtml`, and `parsePureCss`/`inspectPureCss`.
- Biome linting and formatting (`npm run lint`, `npm run format`) with `noGlobalEval` and `noExplicitAny`.
- Node.js 22 and 24 CI test matrix and `.github/dependabot.yml` (grouping `vitest`/`@vitest/*` and ignoring TypeScript major bumps until `rollup-plugin-dts` supports TS 7 natively).
- `CONTRIBUTING.md`, `AGENTS.md`, `docs/adr/0002-fn-ergonomics-inspection-and-fuzz-testing.md`, and `docs/adr/0003-pure-css-parser-and-sanitizer.md`.

### Changed
- Upgraded `vitest` and `@vitest/coverage-v8` to `5.1.2` (with required peer `vite`), `tsup` to `9.0.0`, `@types/node` to `26.6.12`, `actions/checkout` to `7`, and `actions/setup-node` to `7` (`npm audit`: `0` vulnerabilities).
- Raised Vitest coverage thresholds to `90%` lines/statements/functions and `85%` branches.
- Extended bundle isolation check so `dist/html.js` excludes `acorn`/`postcss` and `dist/css.js` excludes `acorn`/`sanitize-html`.

## [0.2.0] - 2026-12-26

### Security
- Replaced `new Function(...)` in `parsePureFn` with a pure AST tree-walking interpreter.
- Eliminated verified v0.1.0 arbitrary code execution, `process.env`/`globalThis` leaks, prototype pollution, and getter-recursion DoS vectors.
- Added resource budgets (`maxCodeLength`, `maxAstDepth`, `maxSteps`, `maxCallDepth`, `maxArrayLength`, `maxStringLength`, `maxObjectKeys`).
- Blocked `Math.random()` by default unless `{ allowRandom: true }` is passed.
- Hardened `parsePureHtml` against protocol-relative URLs, missing `rel="noopener noreferrer nofollow"`, arbitrary CSS `class` injection, and unsafe `allowedTags`/`allowedSchemes` overrides.

### Added
- `src/errors.ts` with structured `PureParseErrorCode` and optional `loc`.
- `inspectPureHtml(dirtyHtml, options?)` powered by `htmlparser2` to fix `strict` mode false positives on benign formatting.
- `SECURITY.md`, `docs/adr/0001-pure-ast-interpreter-and-hardened-html-sanitizer.md`, and bundle-isolation verification.
- Committed `package-lock.json` and enabled CI on `main` and `develop`.

### Breaking Changes
- Renamed package from `pure-parser` to `@samirdamle/pure-parser`.
- Raised `engines.node` to `>=22.12.0` (matching `sanitize-html@2.19.0`).
- Blocked `let`/`var`, `Object.assign`, `Object.defineProperty`, `Object.getOwnPropertyDescriptor`, `Object.getPrototypeOf`, and `Object.setPrototypeOf`.
- Stripped `class` attributes by default in `parsePureHtml` (use `allowClasses`).
- Rejected inherently unsafe HTML tags in `allowedTags` unless `{ allowUnsafeTags: true }` is set.

## [0.1.0] - 2026-12-26

- Initial prototype release using `acorn` AST checks, `new Function(...)`, and `sanitize-html`.
