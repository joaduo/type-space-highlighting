## Every release

1. **Bump `version`** in `package.json`. The Marketplace rejects
   re-publishing an existing version.
2. Commit and push to `main`.
3. Publish — either:
   - **GitHub Release**: *Releases → Draft a new release* → create a tag →
     publish. The workflow runs automatically on `release: published`.
   - **Manual**: *Actions → Publish extension → Run workflow* → pick the
     branch or tag. Use this for the very first publish if you don't want
     to create a Release yet.
4. Watch the run: **Actions → Publish extension**. It runs `npm ci`,
   `compile`, `typecheck`, `test`, then `vsce publish --oidc`.
5. **Verify** a few minutes later:
   <https://marketplace.visualstudio.com/items?itemName=joaduo.typescript-type-space-highlight>

## Notes

- The version that gets published is whatever `package.json` says on the
  ref the workflow runs against — the tag/release name itself is cosmetic.
