# Contributing to `@samirdamle/pure-parser`

## Branch Strategy

1. Create a feature branch from `develop`.
2. Open a pull request targeting `develop`.
3. Do not open feature pull requests directly against `main`.
4. Promote releases by opening a pull request from `develop` to `main`.

## Local Setup

Requires Node.js `>= 22.12.0`.

```bash
npm ci
npm run lint
npm run typecheck
npm run build
npm run verify:bundles
npm run test:coverage
```

## Security and Architecture Guidelines

- Never introduce `eval`, `new Function`, or unvalidated `any` in `src/`.
- Document non-trivial architectural changes as an ADR in `docs/adr/`.
- Add red-team regression tests in `test/fn-security.test.ts` or `test/html.test.ts` for every security fix.
- Maintain at least `90%` lines/statements/functions coverage and `85%` branch coverage.
- Keep `dist/html.js` free of `acorn` imports (`npm run verify:bundles`).
- Follow [SECURITY.md](./SECURITY.md) for private vulnerability reporting.
