#!/bin/zsh

set -u

PROJECT_DIR="/Users/sdavis1/Documents/angelscrydata/tattoo-inspo-feed"
cd "$PROJECT_DIR" || exit 1
clear

if [[ ! -x ".venv/bin/instaloader" ]]; then
  echo "Instaloader is not installed yet. Run Tattoo Inspo Feed once, then try again."
  read -r "?Press Return to close this window…"
  exit 1
fi

exec .venv/bin/python scripts/instagram-login.py
