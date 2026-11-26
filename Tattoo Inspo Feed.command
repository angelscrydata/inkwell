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
  echo
fi

if ! .venv/bin/python -c "import gallery_dl, browser_cookie3" 2>/dev/null; then
  echo "Installing the local Instagram fetcher (one time only)..."
  .venv/bin/python -m pip install gallery-dl browser-cookie3 || exit 1
  echo
fi

exec .venv/bin/python scripts/launcher.py
