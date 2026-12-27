# Changelog

All notable changes to `@samirdamle/pure-parser` are documented in this file.
This project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Support for default parameters and destructuring defaults (`AssignmentPattern`) in `parsePureFn`.
- Support for rest parameters and rest destructuring (`RestElement`) in arrays, objects, and arrow function parameters with blocked-key and resource-limit enforcement.
- `inspectPureFn(code, options?)` returning `{ params, usedNamespaces, usedMethods, usesRandom, astDepth, nodeCount }`.
- `fast-check` property-based and fuzzing tests for both `parsePureFn` and `parsePureHtml`/`inspectPureHtml`.
- Biome linting and formatting (`npm run lint`, `npm run format`) with `noGlobalEval` and `noExplicitAny`.
- Node.js 22 and 24 CI test matrix and `.github/dependabot.yml`.
- `CONTRIBUTING.md` and `docs/adr/0002-fn-ergonomics-inspection-and-fuzz-testing.md`.

### Changed
- Raised Vitest coverage thresholds to `90%` lines/statements/functions and `85%` branches.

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
