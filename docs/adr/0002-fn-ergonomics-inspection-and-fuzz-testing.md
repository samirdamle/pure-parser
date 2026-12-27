# ADR 0002: Pure Function Ergonomics, Static Inspection, Lint Gates, and Fuzz Testing

- **Status:** Accepted
- **Date:** 2026-12-26
- **Deciders:** Samir Damle
- **Builds on:** ADR 0001

## Context

After shipping the pure AST interpreter and hardened HTML sanitizer in v0.2.0, four gaps remained in code quality, developer ergonomics, and automated assurance:
1. Parsed arrow functions did not support default values (`AssignmentPattern`) or rest bindings (`RestElement`).
2. Callers had no way to inspect parameters, namespaces, methods, or AST complexity before executing an untrusted function.
3. No linter or formatter enforced `noGlobalEval` or `noExplicitAny` in CI.
4. Security tests covered known exploits only, without property-based fuzzing across random inputs or a Node 24 CI check.

## Decisions

### 1. Safe Default Values and Rest Bindings
- Support `AssignmentPattern` inside parameters, destructuring patterns, and `const` bindings. Default expressions are validated in lexical scope and evaluated only when the incoming value is `undefined`.
- Support `RestElement` as the last element of arrow parameters, `ArrayPattern`, and `ObjectPattern`. Object rest skips explicitly destructured keys, enforces `assertSafeKey` on every copied key, and checks `maxObjectKeys`. Array/parameter rest checks `maxArrayLength`.

### 2. Static Inspection API (`inspectPureFn`)
Refactor parsing and static validation into `parseAndValidate` inside `src/fn/index.ts`. Export `inspectPureFn(code, options?)` returning:
- `params`: top-level bound parameter names
- `usedNamespaces`: sorted built-in namespaces referenced
- `usedMethods`: sorted static/global/instance method identifiers called
- `usesRandom`: whether `Math.random()` is referenced
- `astDepth`: maximum AST nesting depth
- `nodeCount`: total validated AST nodes

### 3. Biome Enforcement and CI Matrix
- Adopt `@biomejs/biome` with `security.noGlobalEval: "error"` and `suspicious.noExplicitAny: "error"`.
- Run CI on Node.js `22` and `24`, executing `lint`, `typecheck`, `build`, `verify:bundles`, and `test:coverage`.
- Add `.github/dependabot.yml` for weekly npm and GitHub Actions updates.

### 4. Property-Based Fuzzing and Higher Coverage Gates
- Add `fast-check` tests verifying arithmetic consistency, safe rejection of fuzz strings, prototype-pollution resistance on random dictionaries, URL scheme obfuscation blocking, and `strict` mode benign text invariance.
- Raise Vitest coverage thresholds to `90%` lines/statements/functions and `85%` branches.

## Consequences
- Callers can pre-screen LLM-generated expressions with `inspectPureFn` before running them.
- Default values and rest syntax make real-world formulas and data mappers easier to express without sacrificing purity or isolation.
- Automated lint, Node 22/24 matrix, fuzz tests, and tighter coverage thresholds catch regressions before merge.
