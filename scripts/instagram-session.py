#!/usr/bin/env python3
"""Print the current Instaloader session state as JSON."""

from __future__ import annotations

import json
from pathlib import Path

import instaloader


ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = ROOT / ".env"


def main() -> None:
    username = ""
    if ENV_PATH.exists():
        for raw_line in ENV_PATH.read_text().splitlines():
            if raw_line.startswith("INSTAGRAM_USERNAME="):
                username = raw_line.split("=", 1)[1].strip().lstrip("@")
                break
    authenticated = False
    if username:
        try:
            instaloader.Instaloader(quiet=True).load_session_from_file(username)
            authenticated = True
        except Exception:
            pass
    print(json.dumps({"source": "instaloader", "authenticated": authenticated, "username": username or None}))


if __name__ == "__main__":
    main()
