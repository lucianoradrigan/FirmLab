#!/bin/sh
# make release VERSION=x.y.z (Etapa 12.4): the release archives in dist/release/<version>/, built
# locally. Publishes nothing: no push, no registry, no upload (the owner decides where and when).
#
#   embedded-ia-<v>-lite.tar.gz    the built guide (web/), the launcher for every OS (bin/) and the
#                                  double-click wrappers: no Docker needed
#   embedded-ia-<v>.tar.gz         the whole repository at this commit + web/ + bin/: Lite, Standard
#                                  and Full (the images are built by `embedded-ia install`)
#   SHA256SUMS                     checksums of both
#
# Every archive is checked against the excluded material (THIRD_PARTY_NOTICES.md) and the build
# stops if anything of it is inside.
set -eu
version=${VERSION:?usage: make release VERSION=x.y.z}
echo "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$' || { echo "VERSION must be semver: $version"; exit 1; }
root=$(cd "$(dirname "$0")/.." && pwd)
out="$root/dist/release/$version"
work=$(mktemp -d "${TMPDIR:-/tmp}/embedded-ia-release.XXXXXX")
cleanup() { rm -rf -- "${work:?}"; }
trap cleanup EXIT
if [ -d "$out" ]; then rm -rf -- "${out:?}"; fi
mkdir -p "$out"

if [ -n "$(git -C "$root" status --porcelain --untracked-files=no)" ]; then
  echo "Uncommitted changes: a release is built from a commit (git stash or commit first)."
  exit 1
fi
commit=$(git -C "$root" rev-parse --short HEAD)

# 1. The launcher for every OS (Go cross-compiles; static binaries, no runtime).
mkdir -p "$work/bin"
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e GOCACHE=/tmp/gocache -e CGO_ENABLED=0 \
  -v "$root/tools/launcher:/src:ro" -v "$work/bin:/out" -w /src "${GO_IMAGE:-golang:1.27.4-alpine}" sh -c '
  for target in linux/amd64 linux/arm64 darwin/amd64 darwin/arm64 windows/amd64 windows/arm64; do
    os=${target%/*}; arch=${target#*/}; ext=; [ "$os" = windows ] && ext=.exe
    GOOS=$os GOARCH=$arch go build -trimpath -ldflags "-s -w -X main.version='"$version"'" -o /out/embedded-ia-$os-$arch$ext . || exit 1
  done'

# 2. The built guide (make build: the same as the hosted one).
test -f "$root/apps/web/dist/index.html" || { echo "apps/web/dist is missing: make build first"; exit 1; }

# 3. Lite: guide + launcher + wrappers + licences.
lite="$work/embedded-ia-$version-lite"
mkdir -p "$lite"
cp -R "$root/apps/web/dist" "$lite/web"
# Source maps (about 30 MB) help developers, not a student's laptop; the full archive keeps them.
find "$lite/web" -type f -name '*.map' -delete
cp -R "$work/bin" "$lite/bin"
cp "$root/install.sh" "$root/install.ps1" "$root/start.bat" "$root/Embedded IA.command" "$root/LICENSE" "$root/THIRD_PARTY_NOTICES.md" "$lite/"
for doc in instalar-alumnos.md install-students.md; do
  if [ -f "$root/docs/$doc" ]; then cp "$root/docs/$doc" "$lite/"; fi
done
printf '%s\n' "$version ($commit)" > "$lite/VERSION"

# 4. Full: the repository at this commit (tracked files only) + web/ + bin/.
full="$work/embedded-ia-$version"
mkdir -p "$full"
git -C "$root" archive --format=tar HEAD | tar -x -C "$full"
cp -R "$root/apps/web/dist" "$full/web"
cp -R "$work/bin" "$full/bin"
printf '%s\n' "$version ($commit)" > "$full/VERSION"

# 5. Nothing excluded inside (THIRD_PARTY_NOTICES.md: Espressif's reference, the handbook's
# third-party thermal figures, the author's portrait, the reference video, the private PDF).
for dir in "$lite" "$full"; do
  bad=$(cd "$dir" && find . \( -path '*docs-llm/esp32-s3*' -o -path '*thermal_source*' -o -iname '*author_portrait*' \
    -o -iname '*private*.pdf' -o -iname '*.mov' -o -path './source/*' \) -print | head -5)
  if [ -n "$bad" ]; then
    echo "Excluded material in $(basename "$dir"):"
    echo "$bad"
    exit 1
  fi
done

# 6. Archives and checksums. Reproducible order and owner; timestamps from the commit.
stamp=$(git -C "$root" log -1 --format=%ct)
for dir in "$lite" "$full"; do
  name=$(basename "$dir")
  (cd "$work" && tar --sort=name --owner=0 --group=0 --numeric-owner --mtime="@$stamp" -cf - "$name" | gzip -n -9 > "$out/$name.tar.gz")
done
(cd "$out" && sha256sum ./*.tar.gz > SHA256SUMS)

# 7. The images tagged with the version, locally (built by `make images`; nothing is pushed).
grep -v '^#' "$root/infra/images.tsv" | while IFS='	' read -r tag _file _context profile; do
  [ "$profile" = standard ] || continue
  if docker image inspect "$tag" >/dev/null 2>&1; then docker tag "$tag" "${tag%:*}:$version"; fi
done

echo "Release $version ($commit) in dist/release/$version:"
(cd "$out" && du -h ./*.tar.gz && cat SHA256SUMS)
