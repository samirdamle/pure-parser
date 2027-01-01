# @samirdamle/pure-parser

[![CI](https://github.com/samirdamle/pure-parser/actions/workflows/ci.yml/badge.svg)](https://github.com/samirdamle/pure-parser/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@samirdamle/pure-parser)](https://www.npmjs.com/package/@samirdamle/pure-parser)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

> Note: The npm version badge displays after the first publish to npm.
> **Live Playground:** https://samirdamle.github.io/pure-parser/

**Convert JS, HTML, and CSS text into safe, executable code.**

- Parse AI-generated JavaScript code with confidence
- Let users paste their HTML and CSS for templates and styles

## Highlights

- **Pure AST interpreter:** Evaluates arrow functions without `eval` or `new Function`. Compatible with strict Content Security Policies.
- **No host escapes:** Identifiers resolve strictly within lexical scopes. Host globals (`process`, `globalThis`, `window`, `fetch`) do not exist.
- **Prototype-pollution defense:** Blocks `__proto__`, `prototype`, `constructor`, and getter/setter keys statically and at runtime, including in `JSON.parse` and `Object.fromEntries`.
- **Resource budgets:** Enforces limits on code length, AST depth, evaluation steps, call depth, array length, string length, and object keys.
- **Hardened HTML sanitizer:** Blocks protocol-relative URLs, adds `rel="noopener noreferrer nofollow"` to links, strips `class` by default, and rejects unsafe tag overrides.
- **Accurate `strict` mode:** Uses `htmlparser2` policy inspection to avoid false positives on benign formatting (`<br/>`, `&amp;`, uppercase tags, single quotes).
- **Decoupled entry points:** `@samirdamle/pure-parser/html` does not import `acorn` or `postcss`. `@samirdamle/pure-parser/css` does not import `acorn` or `sanitize-html`.
- **Safe CSS stylesheet parser:** Strips `@import`, `@font-face`, `url()`, `!important`, attribute/ID/global selectors, CSS hex escapes, and UI-redressing properties by default, with container `scope` prefixing and `pureParseStyleSheet`.

## Requirements

- Node.js `>= 22.12.0` (aligned with `sanitize-html@2.19.0`)

## Installation

```bash
npm install @samirdamle/pure-parser
```

## Entry Points & Bundle Sizes

| Import Path | Main Exports | Runtime | Isolated Dependencies | CJS Size |
|---|---|---|---|---|
| `@samirdamle/pure-parser` | `pureParser`, `pureParseUi`, `safePureParseUi`, `pureInspectUi`, all helpers | Node 22+ (core `/fn` universal) | `acorn`, `htmlparser2`, `postcss`, `sanitize-html` | ~105 KB |
| `@samirdamle/pure-parser/fn` | `pureParseFn`, `safePureParseFn`, `pureCompileFn`, `safePureCompileFn`, `pureInspectFn`, `createPureFnCache`, `PureParseError` | Node, Browser, Edge (no `unsafe-eval`) | `acorn` only | ~69 KB |
| `@samirdamle/pure-parser/html` | `pureParseHtml`, `safePureParseHtml`, `pureInspectHtml`, `HTML_POLICY_PRESETS`, `createHtmlPolicy`, `PureParseError` | Node / bundlers | `htmlparser2`, `sanitize-html` (no `acorn`/`postcss`) | ~13 KB |
| `@samirdamle/pure-parser/css` | `pureParseCss`, `safePureParseCss`, `pureInspectCss`, `pureParseStyleSheet`, `CSS_POLICY_PRESETS`, `createCssPolicy`, `PureParseError` | Node / Browser / bundlers | `postcss` only (no `acorn`/`sanitize-html`) | ~24 KB |

## Usage

### Pure JavaScript Functions (`pureParseFn`)

```ts
import { pureParser, pureParseFn } from "@samirdamle/pure-parser";
// Or tree-shakeable entry point:
// import { pureParseFn } from "@samirdamle/pure-parser/fn";

const discount = pureParser.fn<(price: number, isVip: boolean) => number>(
  `(price, isVip) => {
    const rate = isVip ? 0.2 : 0.05;
    return Math.round(price * (1 - rate));
  }`
);

discount(100, true); // 80

// Safe pure JS features: optional chaining, nullish coalescing, spread, destructuring,
// default parameters, rest bindings, and non-mutating Array, String, Number, Math, Object, and JSON helpers.
const total = pureParseFn<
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

Reuse validated ASTs across repeated calls with `pureCompileFn` and a bounded LRU cache:

```ts
import { pureCompileFn, createPureFnCache } from "@samirdamle/pure-parser/fn";

const cache = createPureFnCache({ maxEntries: 128 });
const compiled = pureCompileFn<(x: number) => number>(`(x) => x * 2`, { cache });
compiled.fn(21); // 42
compiled.report.params; // ["x"]
```

#### `PureFnOptions`

| Option | Default | Purpose |
|---|---|---|
| `limits` | See below | Override DoS resource budgets |
| `allowRandom` | `false` | Permit non-deterministic `Math.random()` |
| `allowedNamespaces` | `undefined` (all) | Restrict static namespaces (e.g. `["Math"]`) |
| `allowNonFinite` | `false` | Permit `NaN`, `Infinity`, or `-Infinity` in returned values |
| `cache` | `undefined` | Optional bounded LRU cache (`createPureFnCache`) for parsed ASTs |
| `validateArgs` | `undefined` | Runtime validator hook for cloned input arguments |
| `validateResult` | `undefined` | Runtime validator hook for the isolated return value |

#### Default `PureFnLimits`

| Limit | Default |
|---|---|
| `maxCodeLength` | `10_000` |
| `maxAstDepth` | `64` |
| `maxNodes` | `1_000` |
| `maxSteps` | `10_000` |
| `maxTimeoutMs` | `50` |
| `maxCallDepth` | `16` |
| `maxArrayLength` | `10_000` |
| `maxStringLength` | `50_000` |
| `maxObjectKeys` | `1_000` |

### Presentation-Only HTML (`pureParseHtml` / `pureInspectHtml`)

```ts
import { pureInspectHtml, pureParseHtml } from "@samirdamle/pure-parser";
// Or decoupled entry point:
// import { pureParseHtml, pureInspectHtml } from "@samirdamle/pure-parser/html";

const clean = pureParseHtml(
  `<div class="fixed inset-0"><p onclick="alert(1)">Hello <b>world</b></p><script>evil()</script></div>`
);
// => '<div><p>Hello <b>world</b></p></div>'

const withLinks = pureParseHtml(
  `<p class="prose"><a href="https://example.com" target="_blank">Read more</a></p>`,
  { allowLinks: true, allowClasses: ["prose"] }
);
// => '<p class="prose"><a href="https://example.com" rel="noopener noreferrer nofollow">Read more</a></p>'

const report = pureInspectHtml(`<p>a & b</p><script>evil()</script>`);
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
| `allowedHosts` | `undefined` (all) | Hostname allowlist for network URLs (e.g. `["example.com", "*.cdn.example.com"]`) |
| `allowProtocolRelative` | `false` | Allow `//example.com` URLs |
| `allowUnsafeTags` | `false` | Explicit opt-in for inherently unsafe tags (`script`, `style`, `svg`, etc.) |
| `limits` | `{ maxCodeLength: 200_000, maxDepth: 32, maxNodes: 1_000 }` | Resource limits (throws `INPUT_TOO_LARGE` / `RESOURCE_LIMIT`) |
| `strict` | `false` | Throw `PureParseError` (`code: "UNSAFE_HTML"`) on policy violations |

### Presentation-Only CSS (`pureParseCss` / `pureInspectCss` / `pureParseStyleSheet`)

```ts
import { pureInspectCss, pureParseCss } from "@samirdamle/pure-parser/css";

const safeCss = pureParseCss(
  `@import url("https://evil.com/x.css"); body { color: red; } .card { padding: 16px; position: fixed; }`,
  { scope: ".pp-root" },
);
// => '.pp-root .card {\n    padding: 16px\n}'

const cssReport = pureInspectCss(`.card { color: red; position: fixed; }`);
// cssReport.removedProperties => [{ selector: ".card", property: "position", reason: "disallowed property" }]
```

See [ADR 0003](./docs/adr/0003-pure-css-parser-and-sanitizer.md) for the full CSS security policy, defaults, and resource limits.

### Combined UI Bundles (`pureParseUi` / `pureInspectUi`)

```ts
import { pureInspectUi, pureParseUi } from "@samirdamle/pure-parser";

const ui = pureParseUi<(price: number) => number>(
  {
    html: `<div class="card evil"><p onclick="alert(1)">Price</p></div>`,
    css: `.card { padding: 16px; position: fixed; } .evil { color: red; }`,
    fn: `(price) => Math.round(price * 1.1)`,
  },
  { allowClasses: ["card"], scope: ".pp-widget" },
);

const report = pureInspectUi({ html: `<p>Hi</p>`, css: `.card { color: red; }` });
```

See [examples/pure-parser-llm-guardrail.ts](./examples/pure-parser-llm-guardrail.ts) for an LLM guardrail pipeline, [examples/pure-parser-react-ssr.ts](./examples/pure-parser-react-ssr.ts) for React/Next.js SSR cards, and [examples/pure-parser-edge-worker.ts](./examples/pure-parser-edge-worker.ts) for Edge/Cloudflare Workers.

### Non-Throwing Helpers (`safePureParse*`)

Every parser exposes a non-throwing variant returning `PureParseResult<T>` (`{ ok: true; value: T } | { ok: false; error: PureParseError }`):

```ts
import { safePureParseFn } from "@samirdamle/pure-parser/fn";

const res = safePureParseFn<(x: number) => number>(`(x) => x * 2`);
if (res.ok) {
  res.value(21); // 42
} else {
  console.error(res.error.code, res.error.message);
}
```

### Named Policy Presets

Use ready-made immutable presets instead of hand-writing allowlists:

```ts
import { createHtmlPolicy, HTML_POLICY_PRESETS, pureParseHtml } from "@samirdamle/pure-parser/html";
import { CSS_POLICY_PRESETS, createCssPolicy, pureParseCss } from "@samirdamle/pure-parser/css";

const md = pureParseHtml(`<a href="https://example.com">Docs</a>`, HTML_POLICY_PRESETS.markdown);
const cardHtml = pureParseHtml(`<div class="card fixed inset-0">Hi</div>`, createHtmlPolicy("card", { strict: false }));
const cardCss = pureParseCss(`.card { padding: 16px; position: fixed; }`, createCssPolicy("card", { scope: ".widget" }));
```

HTML presets: `strict`, `markdown`, `card`, `email`. CSS presets: `strict`, `card`, `email`.

## Error Handling

All validation, policy, syntax, and limit failures throw `PureParseError` (exported from the root package and all `/fn`, `/html`, and `/css` subpaths) with:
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
5. Pass `allowClasses` explicitly to `pureParseHtml` if you need CSS classes preserved.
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
