# ADR 0001: Pure AST Interpreter, Hardened HTML Sanitizer, and Package Architecture

- **Status:** Accepted
- **Date:** 2026-12-26
- **Deciders:** Samir Damle
- **Scope:** `@samirdamle/pure-parser` v0.2.0

## Context

`pure-parser` converts untrusted strings (such as LLM outputs, user formulas, and dynamic HTML snippets) into pure JavaScript functions and presentation-only HTML.

An audit of v0.1.0 (`42c91e9`) reproduced five critical vulnerabilities in `src/fn.ts` and four defects in `src/html.ts`:

### Verified `src/fn.ts` Failures
1. **Arbitrary code execution:** Shadowing `Math` inside an arrow body bypassed the `CallExpression` static-call check, allowing extraction of `Function` via `Object.getOwnPropertyDescriptor(Object.getPrototypeOf(() => 1), "constructor").value` and invocation via `JSON.stringify({ toJSON: payload })`.
2. **Arbitrary host method calls:** `() => { const Math = globalThis.process; return Math.cwd(); }` executed `process.cwd()`.
3. **Unused free-variable whitelist:** `locals` was populated and never checked. `() => process.env.USER` and `() => globalThis.process.version` leaked host values.
4. **Prototype pollution and global mutation:** `Object.assign(Object.getPrototypeOf({}), { __polluted__: true })` mutated `Object.prototype`. `Object.assign(globalThis, { __pwned__: 42 })` mutated `globalThis`.
5. **Stack-overflow DoS:** Recursive getter definitions triggered `RangeError: Maximum call stack size exceeded`.

Additional defects in `src/fn.ts`:
- `Math.random()` violated purity and determinism.
- `new Function(...)` fails under strict Content Security Policies (no `unsafe-eval`).
- There were no limits on code length, AST depth, evaluation steps, call depth, array length, or string length.
- `structuredClone` threw raw `DataCloneError` on non-cloneable inputs.
- Useful pure expressions (`?.`, `??`, `...`, bounded indexing, `arr.map`, `str.toUpperCase`) were rejected.

### Verified `src/html.ts` Failures
1. **Protocol-relative URL bypass:** `<a href="//evil.com">x</a>` passed unchanged with `allowLinks: true`.
2. **Missing link hardening:** `<a>` elements lacked `rel="noopener noreferrer nofollow"`.
3. **Arbitrary CSS class injection:** `*: ["class"]` allowed layout-spoofing classes (e.g., `fixed inset-0 z-50`).
4. **Broken `strict: true`:** Comparing `sanitized.trim()` to `dirtyHtml.trim()` threw false positives on benign HTML (`<br/>`, `<p>a & b</p>`, `<DIV>hi</DIV>`, single quotes).
5. **Unsafe caller overrides:** Passing `allowedTags: ["script"]` only logged a warning instead of throwing.

### Packaging and Repository Defects
- `src/html.ts` imported `PureParseError` from `src/fn.ts`, pulling `acorn` and `acorn-walk` into the `./html` ESM bundle.
- `package.json` used `"name": "pure-parser"` while `README.md` documented `npm install @samirdamle/pure-parser`.
- `package.json` contained placeholder author email `<[EMAIL_ADDRESS]>`.
- `package-lock.json` was untracked, breaking `npm ci` in `.github/workflows/ci.yml`.
- CI triggered only on `main`, not `develop`.
- `sanitize-html@2.19.0` declares `engines.node >= 22.12.0` while `package.json` declared `>= 18.0.0`.
- Test suite had 7 tests with no coverage gate, no red-team tests, no linting, and no `SECURITY.md`.

## Threat Model

Untrusted inputs originate from LLMs, external APIs, or end users. Attackers attempt to:
- Read host globals (`process`, `globalThis`, `window`, `document`, `fetch`, `require`).
- Reach `Function` or `eval` via prototype chains, reflection APIs, or identifier shadowing.
- Mutate caller arguments, return live host references, or pollute shared prototypes.
- Exhaust CPU, stack, or memory via huge allocations, deep ASTs, repeated strings, or deep nesting.
- Inject scripts, event handlers, protocol-relative URLs, dangerous URL schemes, tabnabbing links, or spoofing CSS classes via HTML.
- Break callers with runtime exceptions or type-confused return values.

Out of scope for v0.2.0:
- Defending against side-channel timing attacks inside the host JS engine.
- Running arbitrary imperative JavaScript (loops, classes, async/await, DOM APIs).

## Decisions

### 1. Replace `new Function` with a Pure Tree-Walking AST Interpreter
`parsePureFn` will parse input with `acorn` (`ecmaVersion: 2022`, `sourceType: "script"` as a `Program` containing exactly one `ExpressionStatement` wrapping a sync `ArrowFunctionExpression`), validate the AST statically, and execute it with an explicit AST evaluator.

Key guarantees:
- **Zero `eval` / `new Function`:** Works under strict CSP (`unsafe-eval` disabled) and across Node, browsers, and Edge runtimes.
- **No host scope leakage:** Evaluation reads identifiers exclusively from lexical `Map`-based environments backed by null-prototype records. Host globals (`process`, `globalThis`, `window`, `fetch`, etc.) do not exist in the environment.
- **No prototype-chain escapes:** Property reads check `Object.prototype.hasOwnProperty.call(target, key)` and block dangerous keys (`__proto__`, `prototype`, `constructor`, `__defineGetter__`, `__defineSetter__`, `__lookupGetter__`, `__lookupSetter__`) at both static validation and runtime.
- **Type-dispatched pure methods:** Method calls never look up methods on host prototypes. They dispatch only to explicitly implemented, pure helper handlers for `Array`, `String`, `Number`, and static namespaces (`Math`, `Number`, `String`, `Boolean`, `Array`, `Object`, `JSON`).
- **Determinism by default:** `Math.random()` is blocked unless `allowRandom: true` is passed. `Date`, `performance`, and `crypto` are never exposed.
- **No mutation:** No assignment, update, `delete`, `Object.assign`, `Object.defineProperty`, or `Object.setPrototypeOf`. Mutating array methods (`push`, `pop`, `splice`, `sort`, `reverse`, `fill`, `copyWithin`, `shift`, `unshift`) are blocked.
- **Resource budgets:** Every parsed function enforces configurable limits on `maxCodeLength`, `maxAstDepth`, `maxSteps`, `maxCallDepth`, `maxArrayLength`, `maxStringLength`, and `maxObjectKeys`.
- **Safe input/output boundary:** Inputs are deep-cloned as pure data (throwing `PureParseError` with `code: "INVALID_INPUT"` for unsupported values such as functions, symbols, or non-plain objects unless primitives/plain objects/arrays). Circular references are rejected cleanly.
- **Optional runtime validation:** Optional `validateArgs` and `validateResult` callbacks let callers enforce runtime contracts (compatible with Zod or Standard Schema wrappers) with zero required dependencies.
- **Comments allowed cleanly:** Parsing as a `Program` with one `ExpressionStatement` permits leading and trailing comments while rejecting multiple statements and trailing tokens.

### 2. Supported Pure JS Subset (`src/fn/`)
- **Function forms:** Synchronous `ArrowFunctionExpression` (concise or block body). Nested pure arrow callbacks are allowed inside pure array higher-order methods.
- **Statements (block body):** `const` declarations (`VariableDeclaration` with `kind === "const"` only), `return` statements, and nested `BlockStatement`.
- **Parameters & bindings:** Simple identifiers and safe non-computed object/array destructuring patterns (blocking dangerous keys).
- **Expressions:** `Literal` (no `RegExp` or `BigInt` unless explicitly safe; disallow `RegExp` to prevent ReDoS), `Identifier`, `BinaryExpression`, `LogicalExpression` (`&&`, `||`, `??`), `UnaryExpression` (`!`, `-`, `+`, `typeof`, `void`), `ConditionalExpression`, `MemberExpression` (dot and bounded computed indexing), `ChainExpression` (optional chaining `?.`), `ArrayExpression` (with `SpreadElement`), `ObjectExpression` (with `SpreadElement`, no getters/setters/methods/computed keys), untagged `TemplateLiteral`, and `CallExpression` (only allowlisted static namespace functions and allowlisted instance methods).
- **Static namespaces:**
  - `Math`: pure numeric functions and constants (`abs`, `acos`, `acosh`, `asin`, `asinh`, `atan`, `atan2`, `atanh`, `cbrt`, `ceil`, `clz32`, `cos`, `cosh`, `exp`, `expm1`, `floor`, `fround`, `hypot`, `imul`, `log`, `log10`, `log1p`, `log2`, `max`, `min`, `pow`, `round`, `sign`, `sin`, `sinh`, `sqrt`, `tan`, `tanh`, `trunc`, constants `E`, `LN10`, `LN2`, `LOG10E`, `LOG2E`, `PI`, `SQRT1_2`, `SQRT2`). `random` allowed only when `allowRandom: true`.
  - `Number`: `isFinite`, `isInteger`, `isNaN`, `isSafeInteger`, `parseFloat`, `parseInt`, constants (`EPSILON`, `MAX_SAFE_INTEGER`, `MIN_SAFE_INTEGER`, `MAX_VALUE`, `MIN_VALUE`, `NaN`, `POSITIVE_INFINITY`, `NEGATIVE_INFINITY`).
  - `String`: `fromCharCode`, `fromCodePoint` (capped by `maxStringLength`).
  - `Boolean`: callable conversion.
  - `Array`: `isArray`, `of`, `from` (capped by `maxArrayLength`, supporting pure arrow mapper).
  - `Object`: `keys`, `values`, `entries`, `fromEntries` (blocking dangerous keys and capping keys).
  - `JSON`: `parse` (stripping dangerous keys and rejecting oversized output), `stringify` (plain data only, capped output).
- **Instance methods (type-dispatched):**
  - `Array`: `at`, `concat`, `every`, `filter`, `find`, `findIndex`, `findLast`, `findLastIndex`, `flat` (bounded depth), `flatMap`, `includes`, `indexOf`, `join`, `lastIndexOf`, `map`, `reduce`, `reduceRight`, `slice`, `some`, `toReversed`, `toSorted`, `toSpliced`. Property: `length`.
  - `String`: `at`, `charAt`, `charCodeAt`, `concat`, `endsWith`, `includes`, `indexOf`, `lastIndexOf`, `padEnd`, `padStart`, `repeat` (capped), `replace` (string needle only), `replaceAll` (string needle only), `slice`, `split` (capped), `startsWith`, `substring`, `toLowerCase`, `toUpperCase`, `trim`, `trimEnd`, `trimStart`. Property: `length`.
  - `Number`: `toFixed` (0..100), `toPrecision` (1..100).

Note: `toSorted` accepts an optional pure arrow comparator and clones before sorting.

### 3. Harden HTML Sanitization and Add Structured Inspection (`src/html.ts`)
- Add `inspectPureHtml(dirtyHtml, options)` returning:
  ```ts
  export interface PureHtmlReport {
    html: string;
    removedTags: string[];
    removedAttributes: Array<{ tag: string; attribute: string }>;
    removedSchemes: string[];
    changed: boolean;
  }
  ```
- Implement `parsePureHtml` on top of `inspectPureHtml`.
- Detect actual violations by parsing the raw input with `htmlparser2` (declared directly in `package.json`) and comparing tags, attributes, and URL schemes against policy, ignoring benign normalization (`<br/>`, `<DIV>`, single quotes, HTML entities like `&amp;`).
- Set `allowProtocolRelative: false` by default.
- Enforce `rel="noopener noreferrer nofollow"` on all allowed `<a>` tags via `transformTags`.
- Deny arbitrary `class` attributes by default (`allowClasses?: boolean | string[] | RegExp | ((className: string, tag: string) => boolean)`).
- Reject inherently dangerous tags in `allowedTags` (`script`, `style`, `iframe`, `object`, `embed`, `applet`, `svg`, `math`, `form`, `input`, `button`, `textarea`, `select`, `link`, `meta`, `base`, `noscript`, `template`) with `PureParseError` (`code: "UNSAFE_CONFIG"`) unless `allowUnsafeTags: true`.
- Enforce `maxLength` (default `200_000` chars) and validate `typeof dirtyHtml === "string"`.

### 4. Shared Error Contract (`src/errors.ts`)
Move `PureParseError` to `src/errors.ts` so `./html` never imports `acorn` or `acorn-walk`.
Add structured fields:
- `code: PureParseErrorCode` (discriminated string literal union)
- `loc?: { line: number; column: number }`

### 5. Module Layout
```
src/
  errors.ts          # PureParseError + PureParseErrorCode
  index.ts           # Unified exports + pureParser object
  fn/
    index.ts         # Public parsePureFn + options/types
    builtins.ts      # Pure static namespaces and type-dispatched methods
    limits.ts        # Default budgets and pure data clone/guard helpers
    validate.ts      # Static AST validator + depth counter
    eval.ts          # Pure tree-walking AST evaluator
  html.ts            # inspectPureHtml + parsePureHtml + PRESENTATION_TAGS
```
Export entry points: `.`, `./fn`, `./html`, plus `"sideEffects": false` in `package.json`.

### 6. Tooling, CI, and Packaging
- Rename package to `@samirdamle/pure-parser` and bump version to `0.2.0`.
- Commit `package-lock.json` so `npm ci` works.
- Update `.github/workflows/ci.yml` to run on `push` and `pull_request` for both `main` and `develop`.
- Add `eslint` (or Biome? Use ESLint? Wait: keep devDependencies minimal—Biome or Vitest coverage v8; Vitest `@vitest/coverage-v8` + TypeScript typecheck including `examples/` via a separate `tsconfig.examples.json` or `tsc --noEmit`).
- Set `engines.node` to `>=22.12.0` to match `sanitize-html@2.19.0` (or verify and document Node 22+ in CI and README).
- Add `SECURITY.md`, comprehensive `README.md` (API, security model, CSP/runtime notes, migration guide from v0.1.0), and fix `package.json` metadata.

## Breaking Changes (v0.1.0 -> v0.2.0)
1. Package name updated to `@samirdamle/pure-parser`.
2. `Math.random()` throws `PureParseError` unless `{ allowRandom: true }` is passed.
3. `Object.assign`, `Object.defineProperty`, `Object.getOwnPropertyDescriptor`, `Object.getPrototypeOf`, and `Object.setPrototypeOf` are blocked.
4. `let` / `var` declarations are blocked; use `const`.
5. `parsePureHtml` strips `class` attributes by default unless `allowClasses` is provided.
6. `parsePureHtml` throws `PureParseError` (`code: "UNSAFE_CONFIG"`) if `allowedTags` contains inherently dangerous tags unless `{ allowUnsafeTags: true }` is passed.
7. `engines.node` raised to `>=22.12.0` to match `sanitize-html@2.19.0`.

## Test Strategy
- Minimum **80%** line, branch, function, and statement coverage enforced in CI (`vitest --coverage`).
- Red-team security regression suite covering every reproduced v0.1.0 exploit plus prototype pollution, getter traps, shadowing, JSON reviver/key attacks, protocol-relative URLs, CSS class spoofing, and DoS budgets.
- Functional suite for the pure JS subset (`?.`, `??`, `...`, destructuring, array/string/Math/Object/JSON methods, comments, nested arrow functions).
- HTML normalization and `strict` / `inspectPureHtml` suite ensuring zero false positives on benign markup.
- TypeScript and bundle verification (confirming `dist/html.js` has no dependency on `acorn`).

## Consequences
- Eliminates all `new Function` / `eval` escape vectors and enables strict CSP compliance.
- Adds predictable CPU and memory safety bounds with modest interpreter overhead (appropriate for formulas, rules, and LLM-generated transforms; not hot numeric kernels).
- Cleanly separates `./fn` and `./html` bundles.
- Requires callers migrating from v0.1.0 to opt in explicitly to `class` attributes, `Math.random()`, or dangerous HTML tags.

## Workstreams (GitHub Issues)
1. Decouple `PureParseError`, add error codes, fix package metadata, commit lockfile, and fix CI.
2. Implement pure AST interpreter and static validator for `parsePureFn` with resource budgets.
3. Harden `parsePureHtml`, fix `strict` mode, and add `inspectPureHtml`.
4. Add unit, red-team security, HTML normalization, bundle-isolation, and coverage tests.
5. Update `README.md`, `SECURITY.md`, and `examples/` for v0.2.0.
