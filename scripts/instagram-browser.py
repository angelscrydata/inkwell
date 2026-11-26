#!/usr/bin/env python3
"""List and validate browser profiles available to The Inkwell."""

from __future__ import annotations

import argparse
import json

from browser_cookies import available_browsers, load_instagram_cookies


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--browser", default="")
    parser.add_argument("--profile", default="Default")
    args = parser.parse_args()
    if args.list:
        print(json.dumps({"browsers": available_browsers()}))
        return
    cookies = load_instagram_cookies(args.browser, args.profile)
    names = {cookie.name for cookie in cookies}
    print(json.dumps({
        "authenticated": "sessionid" in names,
        "browser": args.browser,
        "profile": args.profile,
    }))


if __name__ == "__main__":
    main()
