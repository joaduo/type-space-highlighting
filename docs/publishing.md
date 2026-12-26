# Publishing the Extension

How to publish `typescript-type-space-highlight` so it can be installed
from the editor's extension registry — both in regular VS Code and in
VS Code forks such as **Devin Desktop / Windsurf / Cursor / VSCodium**.

> Status: not published yet. This is the runbook for when we are ready.

## The two registries

Extensions are installed from a registry, and there are two relevant ones:

| Registry | Used by | Auth |
|---|---|---|
| **Visual Studio Marketplace** (Microsoft) | VS Code, GitHub Codespaces | Azure DevOps PAT, or federated identity via CI/CD |
| **Open VSX** (Eclipse Foundation) | Devin Desktop, Windsurf, Cursor, VSCodium, Gitpod | Eclipse account + access token |

The same `.vsix` file is published to both. Keep the extension ID
(`<publisher>.<name>`) **identical** on both registries.

## 1. Prepare metadata

Before the first publish:

- [ ] **Public repository** on GitHub (or GitLab).
- [x] `package.json` → `repository` field pointing at it. This is required
      anyway: `vsce package` currently **fails** because `README.md`
      references `media/screenshot.png` and vsce cannot resolve image URLs
      without a repository URL.
- [ ] Pick a real `publisher` id — ideally your GitHub username (it must
      match the namespace you create on Open VSX).
- [ ] Verify `name` is unique on both registries (search before claiming).
- [ ] `LICENSE` file (already present).
- [ ] Optional: `"icon": "media/icon.png"` with a 128×128 PNG.
- [ ] Bump `version` for every subsequent publish — registries reject
      re-publishing an existing version.

## 2. Publish to Open VSX (Devin Desktop and other forks)

One-time account setup:

1. Create an account at <https://accounts.eclipse.org> — the
   **GitHub Username** field must be *exactly* the GitHub account you will
   use on open-vsx.org.
2. Log in at <https://open-vsx.org> with GitHub, then link the Eclipse
   account (**avatar → Settings → Log in with Eclipse**).
3. Sign the **Publisher Agreement** on your profile page.
4. Generate an **access token**: avatar → Settings → Access Tokens.

Then from the repo:

```sh
npm install -g ovsx

# one-time: create the namespace (must match package.json "publisher")
ovsx create-namespace <publisher-id> -p <open-vsx-token>

# publish the packaged extension
npm run package
ovsx publish typescript-type-space-highlight-<version>.vsix -p <open-vsx-token>
# or: export OVSX_PAT=<token> once, then `ovsx publish <file>.vsix`
```

Open VSX runs pre-publish checks (secrets, malware patterns, name
similarity) and may quarantine suspicious uploads.

## 3. Publish to the VS Marketplace (regular VS Code)

### Option A — Personal Access Token (classic, manual)

1. Azure DevOps → User settings → **Personal access tokens** → New Token.
2. Scopes: **Marketplace → Manage**; organization: all accessible.
3. Create a publisher at <https://marketplace.visualstudio.com/manage>
   (or `vsce create-publisher <id>`).
4. Then:

```sh
vsce login <publisher-id>          # paste the PAT
vsce publish                       # packages + uploads in one step
# or: vsce publish typescript-type-space-highlight-0.0.1.vsix
```

> **Heads-up:** global PATs in Azure DevOps are retired on
> **December 1, 2026**. After that, use Option B (or a non-global PAT if
> still offered for your account type).

### Option B — Federated identity / GitHub Actions (recommended going forward)

Marketplace **Trusted Publishing** supports GitHub Actions via OIDC — no
stored secrets. `.github/workflows/publish.yaml` publishes on every GitHub
Release (or manually via *Actions → Publish extension → Run workflow*):

```sh
npx vsce publish --oidc --no-dependencies
```

requires `@vscode/vsce` 4.x and Node.js 22+.

One-time setup — on the [Marketplace publisher management
page](https://marketplace.visualstudio.com/manage), open the publisher and
select **Trusted Publishing → Create**:

| Field | Value |
|---|---|
| Policy name | any, e.g. `Publish extension` |
| Repository owner | `joaduo` |
| Repository | `type-space-highlighting` |
| Workflow | `publish.yaml` |
| Environment | `production` |

The **Environment** must match the job's `environment:` in the workflow so
the OIDC token carries that claim. The publisher (`joaduo`) must already
exist — create it on the manage page first if it doesn't.

> Note: if the repo is **private**, run the workflow once within 48 hours
> of creating the policy — the first successful token exchange permanently
> activates it.

## 4. CI/CD

`.github/workflows/publish.yaml` publishes on every GitHub Release (or
manual dispatch) — see [release.md](./release.md) for the `release.sh`
flow:

- **VS Marketplace**: `vsce publish --oidc` — no secret needed (Trusted
  Publishing, see [Option B](#option-b--federated-identity--github-actions-recommended-going-forward)).
- **Open VSX**: `ovsx publish` — needs the `OVSX_PAT` repo secret; the job
  skips cleanly while it's unset.

Alternatively, the
[`open-vsx/publish-extensions`](https://github.com/open-vsx/publish-extensions)
template workflow covers both registries plus attaching the `.vsix` to
GitHub Releases, at the cost of storing a Marketplace PAT.

## 5. Verify

- Marketplace listing:
  `https://marketplace.visualstudio.com/items?itemName=<publisher>.<name>`
- Open VSX listing:
  `https://open-vsx.org/extension/<publisher>/<name>`
- Install test in a clean profile:
  `code --install-extension <publisher>.<name>` and the same via the
  Extensions view in Devin Desktop.
- It can take a few minutes for a fresh publish to appear in search.

## Current blockers / TODO before publishing

- [x] GitHub repo URL → add `repository` to `package.json` (unblocks
      `vsce package` with the README screenshot).
- [ ] Decide final `name` and `publisher`.
- [ ] Optional icon.
- [ ] Accounts/tokens: Eclipse + open-vsx.org, Azure DevOps (or GitHub
      Actions OIDC).
