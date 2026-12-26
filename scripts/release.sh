#!/usr/bin/env bash
#
# Release the extension:
#   bump version -> commit -> tag -> push -> GitHub Release
#
# Creating the GitHub Release triggers .github/workflows/publish.yaml,
# which publishes to the VS Marketplace (OIDC trusted publishing) and to
# Open VSX when the OVSX_PAT repo secret is set.
#
# Usage: scripts/release.sh v0.1.0
set -euo pipefail
cd "$(dirname "$0")/.."

die() { echo "error: $*" >&2; exit 1; }

VERSION="${1:-}"
[ -n "$VERSION" ] || die "usage: scripts/release.sh vX.Y.Z"

SEMVER="${VERSION#v}"
[[ "$SEMVER" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] \
  || die "'$VERSION' is not a valid semver — expected vX.Y.Z"
TAG="v$SEMVER"

command -v git >/dev/null || die "git not found"
command -v npm >/dev/null || die "npm not found"
command -v gh  >/dev/null || die "GitHub CLI not found — https://cli.github.com"
gh auth status >/dev/null 2>&1 || die "gh is not authenticated — run: gh auth login"

BRANCH="$(git branch --show-current)"
[ -n "$BRANCH" ] || die "detached HEAD — check out a branch first"

if [ -n "$(git status --porcelain | grep -v '^??')" ]; then
  die "uncommitted changes to tracked files — commit or stash first"
fi

REMOTE=""
for r in $(git remote); do
  case "$(git remote get-url "$r")" in
    *github.com*) REMOTE="$r"; break ;;
  esac
done
[ -n "$REMOTE" ] || die "no remote pointing at github.com found"
OWNER_REPO="$(git remote get-url "$REMOTE" | sed -E 's#^(git@|https://)github\.com[:/]##; s#\.git$##')"

if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
  die "tag $TAG already exists locally"
fi
if git ls-remote --tags "$REMOTE" "refs/tags/$TAG" | grep -q .; then
  die "tag $TAG already exists on $REMOTE"
fi

echo ">> releasing $TAG on branch $BRANCH (remote '$REMOTE' = $OWNER_REPO)"

npm pkg set "version=$SEMVER"
if [ -f package-lock.json ]; then
  SEMVER="$SEMVER" node -e '
    const fs = require("fs");
    const f = "package-lock.json";
    const lock = JSON.parse(fs.readFileSync(f, "utf8"));
    lock.version = process.env.SEMVER;
    if (lock.packages && lock.packages[""]) lock.packages[""].version = process.env.SEMVER;
    fs.writeFileSync(f, JSON.stringify(lock, null, 2) + "\n");
  '
fi

git add package.json package-lock.json
git commit -m "Release $SEMVER"
git tag -a "$TAG" -m "Release $TAG"

git push "$REMOTE" "HEAD:$BRANCH"
git push "$REMOTE" "refs/tags/$TAG"

gh release create "$TAG" --repo "$OWNER_REPO" --verify-tag --generate-notes --title "$TAG"

echo
echo ">> released $TAG — publish workflow triggered:"
echo "   https://github.com/$OWNER_REPO/actions/workflows/publish.yaml"
