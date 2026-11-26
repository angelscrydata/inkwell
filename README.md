# The Inkwell

A locally runnable browser prototype for scrolling chronological posts from curated lists of tattoo artists. It includes local list management, search, saved posts, and a caption-based **Flash only** filter.

## Run it

Requires Node.js 20.6 or newer.

On this Mac, double-click **Tattoo Inspo Feed** on the Desktop. The launcher sets up the local fetcher if needed, starts the server, and opens the feed. To connect Instagram, choose **Connect Instagram** in the left rail, then select a browser and browser profile where you are already signed in. The Inkwell reads only that profile's Instagram cookies and never asks for your password or two-factor code.

Or launch it manually:

```bash
npm start
```

Then open [http://localhost:4173](http://localhost:4173).

The launcher installs the small Python fetcher dependencies on its first run. Lists, selected layout, and saved posts are stored in the repo at `data/state.json` by the local Node server.

## Connect real Instagram posts

The default fetcher is the free, local `gallery-dl` tool. It imports an existing Instagram session from a browser profile, fetches public posts, and immediately caches the post data and media in this repository. Use the browser/profile selectors in the app; no terminal login is required.

```bash
.venv/bin/python -m pip install gallery-dl browser-cookie3
```

The selected browser and internal profile directory are saved in the ignored `.env` file:

```text
INSTAGRAM_SOURCE=gallery-dl
INSTAGRAM_BROWSER=comet
INSTAGRAM_BROWSER_PROFILE=Default
```

You normally do not need to edit these values by hand. **Load more posts** fetches the next older batch for the enabled artists and caches the results in the repo.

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

### API usage and caching

By default, each scraper run requests up to **12 posts per artist**. A first fetch can take roughly 30–90 seconds because Apify may need to start the scraper before collecting posts. Successful results are cached in `data/posts.json`, downloaded images are stored in `data/media/`, and per-artist fetch times are tracked in `data/cache.json`.

The default cache window is **24 hours**. Adding an artist to another list during that window reuses cached posts and does not call Apify again. Adjust either value in `.env`:

```text
APIFY_POST_LIMIT=12
APIFY_CACHE_HOURS=24
```

Setting `APIFY_CACHE_HOURS=0` disables the freshness cache and causes every eligible request to run the scraper. Cached posts and images remain in the repo until removed manually.

## Instagram data

The repository starts empty. It contains no fabricated accounts or posts. Adding a public Instagram handle fetches real posts and caches them locally.
