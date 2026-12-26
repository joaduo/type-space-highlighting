#!/usr/bin/env bash
#
# Release the extension:
#   bump version -> commit -> tag -> push -> GitHub Release
#
# Creating the GitHub Release triggers .github/workflows/publish.yaml,
# which publishes to the VS Marketplace (OIDC trusted publishing) and to
# Open VSX when the OVSX_PAT repo secret is set.
#
# Usage: scripts/release.sh vX.Y.Z
#        scripts/release.sh --help
set -euo pipefail
cd "$(dirname "$0")/.."

die() { echo "error: $*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Usage: scripts/release.sh <version>

Cut a release for the TypeScript Type Space Highlight extension:

  scripts/release.sh v0.1.0

What it does, in order:
  1. Validates the version (semver, vX.Y.Z) and preconditions
     (clean tracked tree, git/npm/gh available, gh authenticated,
      github.com remote, tag not already used).
  2. Sets "version" in package.json and package-lock.json.
  3. Commits the bump, creates an annotated tag vX.Y.Z, and pushes
     both to the GitHub remote.
  4. Creates a GitHub Release with auto-generated notes
     (--generate-notes), which triggers .github/workflows/publish.yaml
     to publish to the VS Marketplace (OIDC trusted publishing) and to
     Open VSX when the OVSX_PAT repo secret is set.

Requirements:
  - Clean working tree for tracked files (untracked files are fine)
  - git, npm, and an authenticated GitHub CLI (gh auth login)
  - A github.com remote and a tag that does not exist yet

Release notes are generated automatically by GitHub from the commits
since the previous tag. To write custom notes, edit the release on
GitHub afterwards, or pass --notes/--notes-file to `gh release create`
in this script.

Examples:
  scripts/release.sh v0.1.0
  scripts/release.sh --help
EOF
}

case "${1:-}" in
  -h|--help|help) usage; exit 0 ;;
esac

VERSION="${1:-}"
if [ -z "$VERSION" ]; then
  usage >&2
  die "missing version — expected vX.Y.Z"
fi
[ "$#" -le 1 ] || die "unexpected argument: $2"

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
