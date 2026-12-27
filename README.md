# @samirdamle/pure-parser

[![CI](https://github.com/samirdamle/pure-parser/actions/workflows/ci.yml/badge.svg)](https://github.com/samirdamle/pure-parser/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@samirdamle/pure-parser)](https://www.npmjs.com/package/@samirdamle/pure-parser)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

> Note: The npm version badge displays after the first publish to npm.
> **Live Playground:** https://samirdamle.github.io/pure-parser/

Safely parse untrusted strings (such as LLM outputs, user formulas, and dynamic templates) into **pure JavaScript functions**, **presentation-only HTML**, and **presentation-only CSS**.

## Highlights

- **Pure AST interpreter:** Evaluates arrow functions without `eval` or `new Function`. Compatible with strict Content Security Policies.
- **No host escapes:** Identifiers resolve strictly within lexical scopes. Host globals (`process`, `globalThis`, `window`, `fetch`) do not exist.
- **Prototype-pollution defense:** Blocks `__proto__`, `prototype`, `constructor`, and getter/setter keys statically and at runtime, including in `JSON.parse` and `Object.fromEntries`.
- **Resource budgets:** Enforces limits on code length, AST depth, evaluation steps, call depth, array length, string length, and object keys.
- **Hardened HTML sanitizer:** Blocks protocol-relative URLs, adds `rel="noopener noreferrer nofollow"` to links, strips `class` by default, and rejects unsafe tag overrides.
- **Accurate `strict` mode:** Uses `htmlparser2` policy inspection to avoid false positives on benign formatting (`<br/>`, `&amp;`, uppercase tags, single quotes).
- **Decoupled entry points:** `@samirdamle/pure-parser/html` does not import `acorn` or `postcss`. `@samirdamle/pure-parser/css` does not import `acorn` or `sanitize-html`.
- **Safe CSS stylesheet parser:** Strips `@import`, `@font-face`, `url()`, `!important`, attribute/ID/global selectors, CSS hex escapes, and UI-redressing properties by default, with container `scope` prefixing and `parsePureStyleSheet`.

## Requirements

- Node.js `>= 22.12.0` (aligned with `sanitize-html@2.19.0`)

## Installation

```bash
npm install @samirdamle/pure-parser
```

## Entry Points & Bundle Sizes

| Import Path | Main Exports | Runtime | Isolated Dependencies | CJS Size |
|---|---|---|---|---|
| `@samirdamle/pure-parser` | `pureParser`, `parsePureUi`, `inspectPureUi`, all helpers | Node 22+ (core `/fn` universal) | `acorn`, `htmlparser2`, `postcss`, `sanitize-html` | ~99 KB |
| `@samirdamle/pure-parser/fn` | `parsePureFn`, `compilePureFn`, `inspectPureFn`, `createPureFnCache` | Node, Browser, Edge (no `unsafe-eval`) | `acorn` only | ~66 KB |
| `@samirdamle/pure-parser/html` | `parsePureHtml`, `inspectPureHtml`, `PRESENTATION_TAGS` | Node / bundlers | `htmlparser2`, `sanitize-html` (no `acorn`/`postcss`) | ~11 KB |
| `@samirdamle/pure-parser/css` | `parsePureCss`, `inspectPureCss`, `parsePureStyleSheet` | Node / Browser / bundlers | `postcss` only (no `acorn`/`sanitize-html`) | ~23 KB |

## Usage

### Pure JavaScript Functions (`parsePureFn`)

```ts
import { pureParser, parsePureFn } from "@samirdamle/pure-parser";
// Or tree-shakeable entry point:
// import { parsePureFn } from "@samirdamle/pure-parser/fn";

const discount = pureParser.fn<(price: number, isVip: boolean) => number>(
  `(price, isVip) => {
    const rate = isVip ? 0.2 : 0.05;
    return Math.round(price * (1 - rate));
  }`
);

discount(100, true); // 80

// Safe pure JS features: optional chaining, nullish coalescing, spread, destructuring,
// default parameters, rest bindings, and non-mutating Array, String, Number, Math, Object, and JSON helpers.
const total = parsePureFn<
  (order?: { items?: Array<{ price: number; active: boolean }> }) => number
>(
  `(order = { items: [] }) =>
    (order?.items ?? [])
      .filter((item) => item.active)
      .reduce((sum, item) => sum + item.price, 0)`
);

// Inspect parameters, namespaces, methods, and AST complexity without executing:
const report = pureParser.inspectFn(
  `(price, { tax = 0.1 } = {}) => Math.round(price * (1 + tax))`
);
// report => { params: ["price", "tax"], usedNamespaces: ["Math"], usedMethods: ["Math.round"], usesRandom: false, ... }
```

Reuse validated ASTs across repeated calls with `compilePureFn` and a bounded LRU cache:

```ts
import { compilePureFn, createPureFnCache } from "@samirdamle/pure-parser/fn";

const cache = createPureFnCache({ maxEntries: 128 });
const compiled = compilePureFn<(x: number) => number>(`(x) => x * 2`, { cache });
compiled.fn(21); // 42
compiled.report.params; // ["x"]
```

#### `PureFnOptions`

| Option | Default | Purpose |
|---|---|---|
| `limits` | See below | Override DoS resource budgets |
| `allowRandom` | `false` | Permit non-deterministic `Math.random()` |
| `cache` | `undefined` | Optional bounded LRU cache (`createPureFnCache`) for parsed ASTs |
| `validateArgs` | `undefined` | Runtime validator hook for cloned input arguments |
| `validateResult` | `undefined` | Runtime validator hook for the isolated return value |

#### Default `PureFnLimits`

| Limit | Default |
|---|---|
| `maxCodeLength` | `10_000` |
| `maxAstDepth` | `64` |
| `maxSteps` | `10_000` |
| `maxCallDepth` | `16` |
| `maxArrayLength` | `10_000` |
| `maxStringLength` | `50_000` |
| `maxObjectKeys` | `1_000` |

### Presentation-Only HTML (`parsePureHtml` / `inspectPureHtml`)

```ts
import { inspectPureHtml, parsePureHtml } from "@samirdamle/pure-parser";
// Or decoupled entry point:
// import { parsePureHtml, inspectPureHtml } from "@samirdamle/pure-parser/html";

const clean = parsePureHtml(
  `<div class="fixed inset-0"><p onclick="alert(1)">Hello <b>world</b></p><script>evil()</script></div>`
);
// => '<div><p>Hello <b>world</b></p></div>'

const withLinks = parsePureHtml(
  `<p class="prose"><a href="https://example.com" target="_blank">Read more</a></p>`,
  { allowLinks: true, allowClasses: ["prose"] }
);
// => '<p class="prose"><a href="https://example.com" rel="noopener noreferrer nofollow">Read more</a></p>'

const report = inspectPureHtml(`<p>a & b</p><script>evil()</script>`);
// report.removedTags => ["script"]
// report.changed => true
```

#### `PureHtmlOptions`

| Option | Default | Purpose |
|---|---|---|
| `allowedTags` | `PRESENTATION_TAGS` | Override allowed HTML tags |
| `allowLinks` | `false` | Allow `<a>` tags with forced `rel="noopener noreferrer nofollow"` |
| `allowClasses` | `false` | `boolean \| string[] \| RegExp \| (cls, tag) => boolean` |
| `allowedSchemes` | `["https", "mailto"]` | Allowed URL schemes (`javascript`, `vbscript`, `data`, `file` always blocked) |
| `allowProtocolRelative` | `false` | Allow `//example.com` URLs |
| `allowUnsafeTags` | `false` | Explicit opt-in for inherently unsafe tags (`script`, `style`, `svg`, etc.) |
| `maxLength` | `200_000` | Maximum input HTML length |
| `strict` | `false` | Throw `PureParseError` (`code: "UNSAFE_HTML"`) on policy violations |

### Presentation-Only CSS (`parsePureCss` / `inspectPureCss` / `parsePureStyleSheet`)

```ts
import { inspectPureCss, parsePureCss } from "@samirdamle/pure-parser/css";

const safeCss = parsePureCss(
  `@import url("https://evil.com/x.css"); body { color: red; } .card { padding: 16px; position: fixed; }`,
  { scope: ".pp-root" },
);
// => '.pp-root .card {\n    padding: 16px\n}'

const cssReport = inspectPureCss(`.card { color: red; position: fixed; }`);
// cssReport.removedProperties => [{ selector: ".card", property: "position", reason: "disallowed property" }]
```

See [ADR 0003](./docs/adr/0003-pure-css-parser-and-sanitizer.md) for the full CSS security policy, defaults, and resource limits.

### Combined UI Bundles (`parsePureUi` / `inspectPureUi`)

```ts
import { inspectPureUi, parsePureUi } from "@samirdamle/pure-parser";

const ui = parsePureUi<(price: number) => number>(
  {
    html: `<div class="card evil"><p onclick="alert(1)">Price</p></div>`,
    css: `.card { padding: 16px; position: fixed; } .evil { color: red; }`,
    fn: `(price) => Math.round(price * 1.1)`,
  },
  { allowClasses: ["card"], scope: ".pp-widget" },
);

const report = inspectPureUi({ html: `<p>Hi</p>`, css: `.card { color: red; }` });
```

See [examples/pure-parser-llm-guardrail.ts](./examples/pure-parser-llm-guardrail.ts) for a complete LLM guardrail pipeline combining `compilePureFn`, `createPureFnCache`, runtime input/output validation (`validateArgs`/`validateResult`), and `inspectPureUi`.

## Error Handling

All validation, policy, syntax, and limit failures throw `PureParseError` with:
- `code`: structured `PureParseErrorCode` (`INVALID_INPUT`, `INPUT_TOO_LARGE`, `SYNTAX_ERROR`, `DISALLOWED_SYNTAX`, `DISALLOWED_IDENTIFIER`, `DISALLOWED_PROPERTY`, `DISALLOWED_CALL`, `DISALLOWED_GLOBAL`, `RESOURCE_LIMIT`, `VALIDATION_ERROR`, `UNSAFE_CONFIG`, `UNSAFE_HTML`, `UNSAFE_CSS`)
- `loc`: optional `{ line, column }` for JS syntax and validation errors

## Security Model & Runtime Notes

See [ADR 0001](./docs/adr/0001-pure-ast-interpreter-and-hardened-html-sanitizer.md) and [SECURITY.md](./SECURITY.md).

- `@samirdamle/pure-parser/fn` uses zero Node-only APIs and zero `eval`/`new Function`. It runs in Node, browsers, and Edge runtimes.
- `@samirdamle/pure-parser/html` wraps `sanitize-html` and `htmlparser2` for server-side/bundled use. For ultra-small browser-only bundles, sanitize directly with `DOMPurify` using `createDomPurifyConfig`:
  ```ts
  import DOMPurify from "dompurify";
  import { createDomPurifyConfig } from "@samirdamle/pure-parser/html";

  const clean = DOMPurify.sanitize(dirtyHtml, createDomPurifyConfig({ allowLinks: true }));
  ```

## Migrating from v0.1.0 to v0.2.0

1. Update package name to `@samirdamle/pure-parser` and Node.js to `>= 22.12.0`.
2. Replace `let`/`var` inside parsed functions with `const`.
3. Pass `{ allowRandom: true }` if you require `Math.random()`.
4. Remove `Object.assign`, `Object.defineProperty`, `Object.getOwnPropertyDescriptor`, `Object.getPrototypeOf`, and `Object.setPrototypeOf` from parsed functions.
5. Pass `allowClasses` explicitly to `parsePureHtml` if you need CSS classes preserved.
6. Pass `{ allowUnsafeTags: true }` only if you intentionally allow inherently unsafe tags.

## Development

```bash
npm ci
npm run lint
npm run typecheck
npm run build
npm run verify:bundles
npm run test:coverage
npm run bench
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CHANGELOG.md](./CHANGELOG.md).

## License

MIT — see [LICENSE](./LICENSE).
