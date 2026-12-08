#!/bin/zsh

set -u

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR" || exit 1
clear

if [[ ! -x ".venv/bin/instaloader" ]]; then
  echo "This login helper requires Instaloader. To use your browser session, choose Connect Instagram in inkwell."
  read -r "?Press Return to close this window…"
  exit 1
fi

exec .venv/bin/python scripts/instagram-login.py
