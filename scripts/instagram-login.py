#!/usr/bin/env python3
"""One-time local Instagram session setup for Instaloader."""

from __future__ import annotations

import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = ROOT / ".env"


def read_username() -> str:
    if ENV_PATH.exists():
        for raw_line in ENV_PATH.read_text().splitlines():
            if raw_line.startswith("INSTAGRAM_USERNAME="):
                return raw_line.split("=", 1)[1].strip().lstrip("@")
    return ""


def update_env(username: str) -> None:
    updates = {"INSTAGRAM_SOURCE": "instaloader", "INSTAGRAM_USERNAME": username}
    lines = ENV_PATH.read_text().splitlines() if ENV_PATH.exists() else []
    output: list[str] = []
    for line in lines:
        key = line.split("=", 1)[0].strip() if "=" in line and not line.lstrip().startswith("#") else ""
        if key in updates:
            output.append(f"{key}={updates.pop(key)}")
        else:
            output.append(line)
    if output and output[-1] != "":
        output.append("")
    output.extend(f"{key}={value}" for key, value in updates.items())
    ENV_PATH.write_text("\n".join(output).rstrip() + "\n")


def main() -> None:
    print("INSTAGRAM CONNECTION — TATTOO INSPO FEED")
    print("==========================================")
    print("This is Instaloader's local login. Your password and two-factor code")
    print("are sent directly to Instagram and are not stored in this project.\n")
    current = read_username()
    prompt = f"Instagram username [{current}]: " if current else "Instagram username: "
    username = input(prompt).strip().lstrip("@") or current
    if not username:
        print("\nNo username entered. Nothing was changed.")
        input("Press Return to close this window…")
        return
    result = subprocess.run([str(ROOT / ".venv/bin/instaloader"), f"--login={username}"], cwd=ROOT)
    if result.returncode == 0:
        update_env(username)
        print(f"\nConnected as @{username}. You can return to Tattoo Inspo Feed.")
    else:
        print("\nLogin was not completed. Nothing was saved; you can try again from the app.")
    input("Press Return to close this window…")


if __name__ == "__main__":
    main()
