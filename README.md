# The Inkwell

A locally runnable browser tool for scrolling chronological posts from tattoo artists. It includes artist visibility controls, custom artist tags, favourites, search, and a caption-based **Flash only** filter.

## Run it

Requires Node.js 20.6 or newer.

On this Mac, double-click **The Inkwell** on the Desktop. The illustrated launcher sets up the local fetcher if needed, starts the server, and opens the feed. To reinstall it, run `scripts/install-macos-launcher.sh`. To connect Instagram, choose **Connect Instagram** in the left rail, then select a browser and browser profile where you are already signed in. The Inkwell reads only that profile's Instagram cookies and never asks for your password or two-factor code.

Or launch it manually:

```bash
npm start
```

Then open [http://localhost:4173](http://localhost:4173).

The launcher installs the small Python fetcher dependencies on its first run. Artists, custom tags, favourites, and the selected layout are stored at `data/state.json` by the local Node server.

## Connect real Instagram posts

The default fetcher is the free, local `gallery-dl` tool. It imports an existing Instagram session from a browser profile, fetches public posts, and immediately caches the post data and media locally. Use the browser/profile selectors in the app; no terminal login is required.

```bash
.venv/bin/python -m pip install gallery-dl browser-cookie3
```

The selected browser and internal profile directory are saved in the ignored `.env` file:

```text
INSTAGRAM_SOURCE=gallery-dl
INSTAGRAM_BROWSER=comet
INSTAGRAM_BROWSER_PROFILE=Default
```

You normally do not need to edit these values by hand. Paste any number of handles into **Add / edit artists**; The Inkwell adds them immediately and downloads up to three artists in parallel. Closing the dialog does not interrupt those downloads. **Load more posts** fetches the next older batch for the enabled artists.

On startup, artists are checked in the background. Results less than 24 hours old are loaded from the local cache, so reopening the app does not repeatedly hit Instagram. Change the window in `.env` if needed:

```text
INSTAGRAM_CACHE_HOURS=24
```

Post metadata, images, and fetch timestamps live in `data/posts.json`, `data/media/`, and `data/cache.json`. These paths are ignored by Git: the cache stays on this Mac and is never committed.

### Optional Apify fallback

This project supports Apify's maintained public Instagram scraper. It reads public accounts without Instagram login and caches the returned post metadata in `data/posts.json` and images in `data/media/`.

1. Create an [Apify account](https://console.apify.com/).
2. Open [Apify Settings → Integrations](https://console.apify.com/settings/integrations) and copy your personal API token.
3. Copy `.env.example` to `.env` and add the token:

   ```text
   APIFY_TOKEN=your_token_here
   ```

4. Restart `npm start`, then use **Add / edit artists** in the app.

The `.env` file is ignored by Git. Never commit the API token. The default actor is `apify/instagram-scraper`; override `APIFY_ACTOR` in `.env` if needed.

## Instagram data

The repository starts empty. It contains no fabricated accounts or posts. Adding a public Instagram handle fetches real posts and caches them locally.
