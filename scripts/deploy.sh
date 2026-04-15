#!/bin/bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

echo "Repo: $ROOT_DIR"
echo
git status --short --branch
echo

if [[ $# -gt 0 ]]; then
  git add .
  git commit -m "$*"
  echo
fi

npx --yes @google/clasp -u owner push
