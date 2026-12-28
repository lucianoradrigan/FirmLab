#!/bin/sh
# Fails if the public repository holds something that belongs elsewhere: instruction files for AI
# coding tools, private notes, local paths of someone's machine, personal email addresses or keys.
# upstream/ (third-party copy) and THIRD_PARTY_NOTICES.md are not checked.
set -eu
cd "$(dirname "$0")/.."
bad=0
fail() { echo "check-public: $1" >&2; bad=1; }
skip=":(exclude)upstream :(exclude)THIRD_PARTY_NOTICES.md :(exclude)tools/check-public.sh :(exclude)pnpm-lock.yaml"

# 1. Instruction files for AI coding tools, and the private notes folder.
files=$(git ls-files -- . ':(exclude)upstream' | grep -E '(^|/)(CLAUDE|AGENTS|GEMINI)\.md$|(^|/)\.(claude|cursor|windsurf|continue)(/|$)|(^|/)\.cursorrules$|(^|/)\.mcp\.json$|(^|/)\.github/copilot-instructions\.md$|^docs/claude/' || true)
[ -z "$files" ] || fail "instruction files or private notes are tracked:
$files"

# 2. Local paths of a real machine. Generic example homes (user, student, pi…) are fine.
# shellcheck disable=SC2086
hits=$(git grep -n -I -E "(^|[^A-Za-z0-9_./-])/home/[a-z][a-z0-9_-]*/|/Users/[A-Za-z][A-Za-z0-9_-]*/|[Cc]:\\\\Users\\\\[A-Za-z]|post_doc" -- . $skip \
  | grep -v -E "/home/(user|student|pi|ubuntu|runner|you|alumno|usuario|node|app)/|/Users/(you|user|name)/|[Cc]:\\\\Users\\\\(you|user|name)" || true)
[ -z "$hits" ] || fail "local paths:
$hits"

# 3. Email addresses: only example domains and no-reply addresses, and the author's contact in the
# README's "Authors and how to cite" (published there at the author's request).
# shellcheck disable=SC2086
hits=$(git grep -n -I -o -E "[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}" -- . $skip \
  | grep -v -i -E "@([a-z0-9.-]+\.)?(example\.(org|com|net|edu)|example|test|local|invalid)$|@users\.noreply\.github\.com$|^[^:]*:[0-9]+:noreply@(github\.com|anthropic\.com)$|^README\.md:[0-9]+:lradrigan@udec\.cl$|^[^:]*:[0-9]+:a@b\.cl$" || true)
[ -z "$hits" ] || fail "email addresses (use an example.org address, or a no-reply one):
$hits"

# 4. Keys and secrets.
# shellcheck disable=SC2086
hits=$(git grep -n -I -E "BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{30}|github_pat_[A-Za-z0-9_]{30}|sk-ant-[A-Za-z0-9_-]{20}|AKIA[0-9A-Z]{16}" -- . $skip || true)
[ -z "$hits" ] || fail "something that looks like a key:
$hits"
envs=$(git ls-files -- . ':(exclude)upstream' | grep -E '(^|/)\.env$|(^|/)\.env\.[a-z]+$' | grep -v -E '\.env\.(example|sample|template)$' || true)
[ -z "$envs" ] || fail ".env files are tracked:
$envs"

# 5. Etapa 28.1.6: the workshops (taller/) hold tools and results, not the work's own notes. Stage
# logbooks (auditoria-etapa-*, PROGRESO.md), notes folders and mentions of the AI tooling or of the
# owner's local folders belong in the private folder outside the repository. Exceptions, each with
# its reason: none today (old-name mentions outside taller/ are history: CHANGELOG, the rename notice,
# legacy keys and formats that keep loading).
files=$(git ls-files -- . ':(exclude)upstream' | grep -E '(^|/)auditoria-etapa-[^/]*$|^taller/(.*/)?notas/|^taller/(.*/)?PROGRESO\.md$' || true)
[ -z "$files" ] || fail "stage logbooks or notes are tracked (move them to the private folder):
$files"
hits=$(git grep -n -I -i -E "claude|docs/claude|embedded-ia" -- taller || true)
[ -z "$hits" ] || fail "mentions of the AI tooling or of local folders inside taller/:
$hits"

[ "$bad" = 0 ] || exit 1
echo "check-public: ok"
