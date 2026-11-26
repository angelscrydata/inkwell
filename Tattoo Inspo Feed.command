#!/bin/zsh

set -u

PROJECT_DIR="/Users/sdavis1/Documents/angelscrydata/tattoo-inspo-feed"
cd "$PROJECT_DIR" || exit 1

clear
echo "TATTOO INSPO FEED"
echo "-----------------"
echo

if [[ ! -x ".venv/bin/python" ]]; then
  echo "Setting up the free local Instagram fetcher (one time only)..."
  python3 -m venv .venv || exit 1
  .venv/bin/python -m pip install instaloader || exit 1
  echo
fi

exec .venv/bin/python scripts/launcher.py
