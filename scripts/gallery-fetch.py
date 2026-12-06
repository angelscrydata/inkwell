#!/usr/bin/env python3
"""Fetch public Instagram posts with gallery-dl and a selected browser session."""

from __future__ import annotations

import argparse
import http.cookiejar
import json
import os
import subprocess
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from browser_cookies import load_instagram_cookies


ROOT = Path(__file__).resolve().parent.parent


def parse_date(value: str) -> datetime | None:
    if not value:
        return None
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed.replace(tzinfo=parsed.tzinfo or timezone.utc)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("handle")
    parser.add_argument("--limit", type=int, default=24)
    parser.add_argument("--before", default="")
    parser.add_argument("--after", default="")
    args = parser.parse_args()
    handle = args.handle.lstrip("@").strip().lower()
    limit = max(1, min(100, args.limit))
    before = parse_date(args.before)
    after = parse_date(args.after)
    browser = os.environ.get("INSTAGRAM_BROWSER", "comet")
    profile = os.environ.get("INSTAGRAM_BROWSER_PROFILE", "Default")
    cookies = load_instagram_cookies(browser, profile)
    cookie_names = {cookie.name for cookie in cookies}
    if "sessionid" not in cookie_names:
        raise RuntimeError(f"No Instagram login was found in {browser} profile {profile}.")

    cookie_file = tempfile.NamedTemporaryFile(prefix="inkwell-instagram-", suffix=".txt", delete=False)
    cookie_file.close()
    try:
        jar = http.cookiejar.MozillaCookieJar(cookie_file.name)
        for cookie in cookies:
            jar.set_cookie(cookie)
        jar.save(ignore_discard=True, ignore_expires=True)
        scan_limit = limit if not before and not after else min(200, max(limit * 5, 100))
        command = [
            str(ROOT / ".venv/bin/gallery-dl"),
            "--config-ignore",
            "--cookies", cookie_file.name,
            "--post-range", f"1-{scan_limit}",
            "-J",
            f"https://www.instagram.com/{handle}/",
        ]
        result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, timeout=180)
    finally:
        Path(cookie_file.name).unlink(missing_ok=True)
    if result.returncode:
        message = result.stderr.strip().splitlines()[-1] if result.stderr.strip() else "Instagram fetch failed."
        raise RuntimeError(message)
    messages = json.loads(result.stdout)
    posts: dict[str, dict] = {}
    for message in messages:
        if not message or message[0] not in (2, 3):
            continue
        metadata = message[-1] if isinstance(message[-1], dict) else {}
        post_id = str(metadata.get("post_id") or metadata.get("sidecar_media_id") or "")
        shortcode = metadata.get("post_shortcode") or metadata.get("sidecar_shortcode")
        if not post_id or not shortcode:
            continue
        date_value = metadata.get("date") or metadata.get("post_date")
        post_date = parse_date(str(date_value)) if date_value else None
        if post_date and before and post_date >= before:
            continue
        if post_date and after and post_date < after:
            continue
        user = metadata.get("user") or {}
        post = posts.setdefault(post_id, {
            "id": post_id,
            "shortCode": shortcode,
            "url": metadata.get("post_url") or f"https://www.instagram.com/p/{shortcode}/",
            "caption": metadata.get("description") or "",
            "hashtags": [str(tag).lstrip("#") for tag in metadata.get("tags") or []],
            "timestamp": post_date.astimezone(timezone.utc).isoformat().replace("+00:00", "Z") if post_date else "",
            "images": [],
            "isVideo": False,
            "ownerUsername": metadata.get("username") or user.get("username") or handle,
            "ownerFullName": metadata.get("fullname") or user.get("full_name") or handle,
            "ownerProfilePicUrl": user.get("profile_pic_url") or (user.get("hd_profile_pic_url_info") or {}).get("url") or "",
        })
        if message[0] == 3:
            media_url = message[1]
            extension = str(metadata.get("extension") or "").lower()
            if extension in {"jpg", "jpeg", "png", "webp"} and media_url not in post["images"]:
                post["images"].append(media_url)
            elif extension in {"mp4", "mov", "m4v", "webm"}:
                post["isVideo"] = True
                preview = metadata.get("display_url") or metadata.get("thumbnail_url") or metadata.get("preview_url")
                if preview and preview not in post["images"]:
                    post["images"].append(preview)
            elif not post["images"]:
                preview = metadata.get("display_url") or metadata.get("thumbnail_url") or metadata.get("preview_url")
                if preview:
                    post["images"].append(preview)
    output = [post for post in posts.values() if post["images"]][:limit]
    if not output:
        raise RuntimeError(f"No image posts were returned for @{handle}.")
    print(json.dumps({"profile": {
        "username": output[0]["ownerUsername"],
        "fullName": output[0]["ownerFullName"],
        "profilePicUrl": next((post["ownerProfilePicUrl"] for post in output if post["ownerProfilePicUrl"]), ""),
    }, "posts": output}))


if __name__ == "__main__":
    main()
