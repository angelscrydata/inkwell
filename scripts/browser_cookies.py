"""Load only Instagram cookies from a user-selected local browser profile."""

from __future__ import annotations

import json
from pathlib import Path

import browser_cookie3


HOME = Path.home()


def _profile_names(root: Path) -> list[dict[str, str]]:
    state_path = root / "Local State"
    names: dict[str, str] = {}
    try:
        state = json.loads(state_path.read_text())
        names = {key: value.get("name", key) for key, value in state.get("profile", {}).get("info_cache", {}).items()}
    except (OSError, ValueError):
        pass
    profiles = []
    for directory in [root / "Default", *sorted(root.glob("Profile *"))]:
        cookie_file = directory / "Cookies"
        if cookie_file.exists():
            profiles.append({"id": directory.name, "name": names.get(directory.name, directory.name)})
    return profiles


def available_browsers() -> list[dict]:
    choices = []
    chromium_roots = [
        ("comet", "Comet", HOME / "Library/Application Support/Comet"),
        ("chrome", "Google Chrome", HOME / "Library/Application Support/Google/Chrome"),
        ("brave", "Brave", HOME / "Library/Application Support/BraveSoftware/Brave-Browser"),
        ("edge", "Microsoft Edge", HOME / "Library/Application Support/Microsoft Edge"),
        ("chromium", "Chromium", HOME / "Library/Application Support/Chromium"),
        ("vivaldi", "Vivaldi", HOME / "Library/Application Support/Vivaldi"),
    ]
    for browser_id, label, root in chromium_roots:
        profiles = _profile_names(root)
        if profiles:
            choices.append({"id": browser_id, "name": label, "profiles": profiles})
    safari_cookies = [
        HOME / "Library/Containers/com.apple.Safari/Data/Library/Cookies/Cookies.binarycookies",
        HOME / "Library/Cookies/Cookies.binarycookies",
    ]
    if any(path.exists() for path in safari_cookies):
        choices.append({"id": "safari", "name": "Safari", "profiles": [{"id": "Default", "name": "Default"}]})
    return choices


def load_instagram_cookies(browser: str, profile: str):
    browser = browser.lower().strip()
    profile = profile.strip() or "Default"
    roots = {
        "comet": HOME / "Library/Application Support/Comet",
        "chrome": HOME / "Library/Application Support/Google/Chrome",
        "brave": HOME / "Library/Application Support/BraveSoftware/Brave-Browser",
        "edge": HOME / "Library/Application Support/Microsoft Edge",
        "chromium": HOME / "Library/Application Support/Chromium",
        "vivaldi": HOME / "Library/Application Support/Vivaldi",
    }
    if browser == "safari":
        return browser_cookie3.safari(domain_name="instagram")
    if browser not in roots:
        raise ValueError(f"Unsupported browser: {browser}")
    cookie_file = roots[browser] / profile / "Cookies"
    if not cookie_file.exists():
        raise ValueError(f"The selected {browser} profile does not have a cookie database.")
    if browser == "comet":
        return browser_cookie3.ChromiumBased(
            browser="Comet",
            cookie_file=str(cookie_file),
            domain_name="instagram",
            os_crypt_name="comet",
            osx_key_service="Comet Safe Storage",
            osx_key_user="Comet",
        ).load()
    loaders = {
        "chrome": browser_cookie3.Chrome,
        "brave": browser_cookie3.Brave,
        "edge": browser_cookie3.Edge,
        "chromium": browser_cookie3.Chromium,
        "vivaldi": browser_cookie3.Vivaldi,
    }
    return loaders[browser](cookie_file=str(cookie_file), domain_name="instagram").load()

