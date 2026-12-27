# Security Policy

## Supported Versions

| Version | Supported |
|---|---|
| 0.2.x | Yes |
| 0.1.x | No (upgrade to 0.2.x immediately) |

v0.1.0 used `new Function(...)` with an incomplete AST check and contained known code-execution, global-leak, and prototype-pollution vulnerabilities documented in [ADR 0001](./docs/adr/0001-pure-ast-interpreter-and-hardened-html-sanitizer.md).

## Reporting a Vulnerability

Please do not open public issues for security vulnerabilities.
Report vulnerabilities privately through GitHub Security Advisories:
https://github.com/samirdamle/pure-parser/security/advisories/new

Include:
- Affected version and entry point (`/fn` or `/html`)
- Minimal reproduction input and options
- Expected vs actual behavior
- Environment (Node.js / browser / runtime version)

## Scope

In scope:
- Escaping the pure AST interpreter to access host globals, prototypes, `eval`, or `Function`
- Mutating caller inputs or host prototypes from parsed functions
- Bypassing resource limits (`maxSteps`, `maxAstDepth`, `maxArrayLength`, `maxStringLength`, `maxObjectKeys`)
- XSS, unsafe URL scheme, protocol-relative URL, or `class`-filter bypasses in `parsePureHtml` / `inspectPureHtml`
- CSS exfiltration (`@import`, `@font-face`, attribute selectors, `url()`), CSS escape obfuscation, UI-redressing property leaks, or `scope` escapes in `parsePureCss` / `inspectPureCss`

Out of scope:
- Host JS engine timing side channels
- Explicit unsafe opt-ins (`allowUnsafeTags: true`, `allowClasses: true`, `allowRandom: true`)
