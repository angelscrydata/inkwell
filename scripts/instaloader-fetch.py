import argparse
import json
import os
from datetime import datetime, timezone

import instaloader


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("handle")
    parser.add_argument("--limit", type=int, default=24)
    parser.add_argument("--before", default="")
    parser.add_argument("--after", default="")
    parser.add_argument("--profile-only", action="store_true")
    args = parser.parse_args()
    handle = args.handle.lstrip("@").strip().lower()
    before = datetime.fromisoformat(args.before.replace("Z", "+00:00")) if args.before else None
    after = datetime.fromisoformat(args.after.replace("Z", "+00:00")) if args.after else None
    if before and before.tzinfo is None:
        before = before.replace(tzinfo=timezone.utc)
    if after and after.tzinfo is None:
        after = after.replace(tzinfo=timezone.utc)
    loader = instaloader.Instaloader(
        download_pictures=False,
        download_videos=False,
        download_video_thumbnails=False,
        download_geotags=False,
        download_comments=False,
        save_metadata=False,
        compress_json=False,
        quiet=True,
    )
    session_username = os.environ.get("INSTAGRAM_USERNAME", "").strip()
    if session_username:
        loader.load_session_from_file(session_username)
    profile = instaloader.Profile.from_username(loader.context, handle)
    posts = []

    if args.profile_only:
        print(json.dumps({"profile": {"username": profile.username, "fullName": profile.full_name, "profilePicUrl": str(profile.profile_pic_url)}, "posts": []}))
        return

    for post in profile.get_posts():
        if len(posts) >= args.limit:
            break
        post_date = post.date_utc.replace(tzinfo=timezone.utc)
        if before and post_date >= before:
            continue
        if after and post_date < after:
            break
        if post.typename == "GraphSidecar":
            images = [node.display_url for node in post.get_sidecar_nodes()]
        else:
            images = [post.url]
        posts.append(
            {
                "id": str(post.mediaid),
                "shortCode": post.shortcode,
                "url": f"https://www.instagram.com/p/{post.shortcode}/",
                "caption": post.caption or "",
                "hashtags": list(post.caption_hashtags),
                "timestamp": post.date_utc.isoformat() + "Z",
                "images": images,
                "ownerUsername": profile.username,
                "ownerFullName": profile.full_name or profile.username,
                "ownerProfilePicUrl": str(profile.profile_pic_url),
            }
        )

    print(json.dumps({"profile": {"username": profile.username, "fullName": profile.full_name, "profilePicUrl": str(profile.profile_pic_url)}, "posts": posts}))


if __name__ == "__main__":
    main()
