# Agent Instructions

## Workflow

- Target feature PRs at `develop`. Promote releases from `develop` to `main` via PR.
- Merge PRs automatically once every required CI check passes (`test (22)` and `test (24)`).
- After each action, recommend the next best improvements as an expert architect with short justifications.
- Present next-step choices with clickable options via `ask_question`, including a `Go` option for the recommended action.
- Do not use eyebrow labels in UI or demo pages.

## Architecture and Security

- Read [docs/adr/0001-pure-ast-interpreter-and-hardened-html-sanitizer.md](./docs/adr/0001-pure-ast-interpreter-and-hardened-html-sanitizer.md) and [docs/adr/0002-fn-ergonomics-inspection-and-fuzz-testing.md](./docs/adr/0002-fn-ergonomics-inspection-and-fuzz-testing.md) before changing `src/fn/` or `src/html.ts`.
- Keep `src/fn/` free of `eval`, `new Function`, host-global lookups, and unvalidated `any`.
- Keep `dist/html.js` free of `acorn` imports (`npm run verify:bundles`).
- Follow [CONTRIBUTING.md](./CONTRIBUTING.md) and [SECURITY.md](./SECURITY.md) for local checks, coverage gates, and vulnerability handling.

## Verification

Run these checks before opening a PR:

```bash
npm run lint && npm run typecheck && npm run build && npm run verify:bundles && npm run test:coverage
```
