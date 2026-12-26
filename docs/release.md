## Every release

1. Commit and push to `main`.
2. Publish — either:
   - **GitHub Release**: *Releases → Draft a new release* → create a tag
     `vX.Y.Z` → publish. The workflow runs automatically and publishes
     version `X.Y.Z`.
   - **Manual**: *Actions → Publish extension → Run workflow* → pick a
     branch or tag. Optionally enter a version; if empty, it uses the tag
     name (when a tag is selected) or the `package.json` version.
3. Watch the run: **Actions → Publish extension**. It runs `npm ci`,
   `compile`, `typecheck`, `test`, `npm version`, then
   `vsce publish --oidc`.
4. **Verify** a few minutes later:
   <https://marketplace.visualstudio.com/items?itemName=joaduo.typescript-type-space-highlight>

## Notes

- The version comes from the **tag** (or dispatch input) — the workflow
  runs `npm version` before packaging, so the Marketplace version always
  matches the release tag. `package.json` in the repo can stay at `0.0.1`.
- The Marketplace rejects re-publishing an existing version.
- For local packaging (`npm run package`) and Open VSX, bump `version` in
  `package.json` manually first — the tag sync only happens in CI.
