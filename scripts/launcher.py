#!/usr/bin/env python3
"""Friendly local launcher for Tattoo Inspo Feed."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = ROOT / ".env"
URL = "http://127.0.0.1:4173"
LOG_PATH = ROOT / ".tattoo-feed.log"


def server_is_ready() -> bool:
    try:
        with urllib.request.urlopen(f"{URL}/api/state", timeout=0.6) as response:
            return response.status == 200
    except (urllib.error.URLError, TimeoutError):
        return False


def launch_server() -> None:
    if server_is_ready():
        print("Tattoo Inspo Feed is already running.")
        return
    # Finder doesn't inherit the terminal's Homebrew PATH.
    node_path = os.pathsep.join((
        os.environ.get("PATH", os.defpath),
        "/opt/homebrew/bin",
        "/usr/local/bin",
    ))
    node = shutil.which("node", path=node_path)
    if not node:
        raise SystemExit("Node.js was not found. Install Node.js, then open The Inkwell again.")

    with LOG_PATH.open("a") as log:
        subprocess.Popen(
            [node, "--env-file-if-exists=.env", "server.mjs"],
            cwd=ROOT,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    print("Starting Tattoo Inspo Feed", end="", flush=True)
    for _ in range(40):
        if server_is_ready():
            print(" done.")
            return
        print(".", end="", flush=True)
        time.sleep(0.25)
    print(f"\nThe server did not start. Details are in {LOG_PATH}")
    raise SystemExit(1)


def main() -> None:
    launch_server()
    subprocess.run(["open", URL], check=False)
    print("The feed is open in your browser. You can close this window.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nLauncher cancelled.")
        sys.exit(1)
