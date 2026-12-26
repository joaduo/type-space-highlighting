# Releasing the Extension

## Every release

```sh
scripts/release.sh vX.Y.Z
```

Run `scripts/release.sh --help` for a full description of what it does
and its requirements.

The script bumps `version` in `package.json` + lockfile, commits, tags
`vX.Y.Z`, pushes to the GitHub remote, and creates a GitHub Release —
which triggers `.github/workflows/publish.yaml` to publish to the VS
Marketplace (OIDC trusted publishing) and to Open VSX.

Requires: clean tracked tree, `gh auth login`, and a tag that doesn't
exist yet. See [publishing.md](./publishing.md) for the one-time account
setup.

Manual alternative — *Actions → Publish extension → Run workflow*: pick a
branch or tag and optionally a version (empty = tag name or `package.json`
version).

## Notes

- Registries reject re-publishing an existing version — always pick a new
  one.
- Open VSX publishes only once the `OVSX_PAT` repo secret exists
  (Settings → Secrets and variables → Actions → New repository secret)
  and the `joaduo` namespace exists on open-vsx.org; until then that job
  skips cleanly.
- The tag is the source of truth: the script commits the version bump, so
  `package.json` at `vX.Y.Z` already says `X.Y.Z`.
