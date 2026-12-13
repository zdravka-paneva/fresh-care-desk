#!/usr/bin/env bash
# Look for leaked keys in a project folder (repo + n8n exports) before commit / hand-in.
# Usage: bash scan_secrets.sh [folder]     Exit code 1 if something suspicious is found.
# Prints file:line and the pattern name, with the matched value masked.
set -u
DIR="${1:-.}"
PATTERN='sb_secret_[A-Za-z0-9_-]{10,}|eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|sk-(ant-|proj-)?[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|xox[abp]-[A-Za-z0-9-]{10,}|postgres(ql)?://[^:[:space:]]+:[^@[:space:]]{6,}@|-----BEGIN [A-Z ]*PRIVATE KEY-----|"(apiKey|api_key|secret|password|token)"[[:space:]]*:[[:space:]]*"[^"{=$][^"]{11,}"'

found=0
while IFS= read -r line; do
  [ -z "$line" ] && continue
  found=1
  file="${line%%:*}"; rest="${line#*:}"; lineno="${rest%%:*}"
  echo "SUSPICIOUS  $file:$lineno"
done < <(grep -rInE "$PATTERN" "$DIR" \
  --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.next --exclude-dir=.vercel \
  --exclude=package-lock.json --exclude=pnpm-lock.yaml --exclude=yarn.lock \
  --exclude=scan_secrets.sh --exclude=check_n8n.py 2>/dev/null)

# Real env files must never be committed.
if git -C "$DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  tracked=$(git -C "$DIR" ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$' || true)
  if [ -n "$tracked" ]; then
    found=1
    echo "TRACKED ENV FILE(S):"; echo "$tracked"
  fi
fi

if [ "$found" -eq 0 ]; then
  echo "OK: no secrets found in $DIR"
else
  echo "Review the lines above. Rotate any real key that was ever committed, then clean history."
  exit 1
fi
