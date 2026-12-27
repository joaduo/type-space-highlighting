<!-- project: type-space-highlighting -->

# Add TypeScript Version Compatibility CI

# Plan: Add TypeScript Version Compatibility CI

## Goal
Add automated CI coverage to verify that the extension works with multiple supported TypeScript compiler versions.

## Context (verified in the repo)
- `typescript` is a runtime dependency at `^5.6.0` (lockfile pins 5.9.3); the extension calls the compiler API directly in `src/typeRanges.ts` and `src/camoTokens.ts`, so API drift across TS versions is the real risk.
- Test suite: `vitest run` (`test/*.test.ts`); typecheck: `tsc --noEmit`; build: `node esbuild.mjs`.
- Package manager is pinned to npm by `package-lock.json` — CI must use `npm ci`, not pnpm.
- No `.github/` directory exists yet; this plan creates the first workflow.
- `engines.vscode` is `^1.85.0`; supported TS range should be documented (README or `docs/`).

## Status: completed

- `.github/workflows/typescript-compatibility.yaml` runs `npm ci`, pins each
  matrix version with `npm install --no-save`, prints `npx tsc --version`,
  then runs `npm run typecheck` and `npm test`.
- Matrix: `5.6.2`, `5.7.3`, `5.8.3`, `5.9.3` — the last patch of every 5.x
  minor inside `typescript: ^5.6.0`. `5.6.0` was never published (first
  stable in the line is `5.6.2`); TypeScript 6+/7.x is outside the declared
  range and intentionally not covered.
- All four versions verified locally: typecheck + vitest pass on each.
- Supported range documented in README "Requirements".

## Tasks
1. Inspect the current package configuration and identify the TypeScript dependency and minimum supported version (`^5.6.0` in `package.json`; confirm the lowest 5.x the API usage actually supports).
2. Define a reasonable compatibility matrix covering:
   - The minimum supported TypeScript version (5.6.x).
   - The latest stable TypeScript version.
   - At least one intermediate version, if relevant (e.g. the lockfile-pinned 5.9.x).
3. Configure GitHub Actions (`.github/workflows/`) to run the existing test suite against each version.
4. Ensure each matrix job installs the intended TypeScript version explicitly (e.g. `npm install typescript@<version> --save-exact` or an exact-version step after `npm ci`), so no job relies on the lockfile or a global install.
5. Run `npm run typecheck` and `npm test` in each matrix job so failures identify the TypeScript version that caused them (matrix values should appear in job names/logs).
6. Document the supported TypeScript version range (README and/or `docs/`).

## Constraints
- Keep the existing development workflow unchanged.
- Avoid unnecessary duplication in CI configuration.
- Do not claim compatibility with versions that have not been tested.
- Do not add TypeScript versions outside the project's actual support policy.
- Respect the pinned npm lockfile — do not migrate to pnpm/yarn.

## Acceptance Criteria
- CI runs the test suite against every version in the compatibility matrix.
- All matrix jobs use the intended compiler version.
- Failures are clearly attributable to a specific version.
- The supported TypeScript version range is documented.
