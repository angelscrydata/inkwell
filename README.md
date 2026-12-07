# The Inkwell

A local, chronological Instagram feed for tattoo artists, shops, and collectives. Build a library of accounts you want to follow and browse their work newest first.

![The Inkwell feed with the artist sidebar open and three columns of tattoo posts](docs/feed.jpg)

## Browse your library

- **Browse your artists** to search by name or handle, sort A–Z or by Recently added, and pin favourites with a star. Use the checkboxes to decide which accounts appear in **All artists**.
- Open an artist page to browse their posts, add tags such as `edmonton` or `fine line`, and visit their Instagram profile. Click a post’s heart to add it to **Favourites**.
- Search captions, narrow by date, or turn on **Flash only** to match captions containing “flash.” Choose one to four columns and use the heart logo to return to the latest posts.
- Use **Find new posts** to check for updates in the background. Keep browsing, then click **Update feed** when you’re ready. **Load more posts** fetches older posts for the current view.

![The Inkwell with Flash only enabled and a filtered collection of tattoo designs](docs/flash.jpg)

Screenshots show the running app with sample accounts and original AI-generated tattoo artwork.

## Run it

Requires [Node.js 22.9 or newer](https://nodejs.org/api/cli.html#--env-file-if-existsfile). For Instagram fetching, set up the local Python environment once:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install gallery-dl browser-cookie3
```

Start the app from the project folder:

```bash
npm start
```

Open [http://localhost:4173](http://localhost:4173). On macOS, you can also run `./scripts/install-macos-launcher.sh` and double-click **The Inkwell** on your Desktop.

## Connect real Instagram posts

Choose **Connect Instagram** in the sidebar, then select a browser profile where you’re already signed in. The default fetcher, `gallery-dl`, uses that profile’s Instagram session to fetch public posts and cache them locally. Enter your Instagram credentials in Instagram itself.

The selected browser and internal profile directory are saved in the ignored `.env` file:

```text
INSTAGRAM_SOURCE=gallery-dl
INSTAGRAM_BROWSER=comet
INSTAGRAM_BROWSER_PROFILE=Default
```

You can paste multiple handles into **Add / edit artists**, one per line. The Inkwell adds the accounts immediately and downloads posts for up to three accounts in parallel, even after you close the dialog.

On startup, artists are checked in the background. Results less than 24 hours old are loaded from the local cache, so reopening the app does not repeatedly hit Instagram. Change the window in `.env` if needed:

```text
INSTAGRAM_CACHE_HOURS=24
```

The local server stores your library, tags, stars, favourites, and layout in `data/state.json`. Cached post metadata, images, and fetch timestamps live in `data/posts.json`, `data/media/`, and `data/cache.json`. Git ignores the cache.

### Optional Apify fallback

Apify can fetch recent public posts as an alternative to `gallery-dl`. The Inkwell still expects a connected browser session, and **Load more posts** uses the local fetcher.

1. Create an [Apify account](https://console.apify.com/).
2. Open [Apify Settings → Integrations](https://console.apify.com/settings/integrations) and copy your personal API token.
3. After connecting Instagram in the app, add the following values to `.env` in the project folder:

   ```text
   INSTAGRAM_SOURCE=apify
   APIFY_TOKEN=your_token_here
   ```

4. Restart `npm start`, then use **Add / edit artists** in the app.

The `.env` file is ignored by Git. Never commit the API token. The default actor is `apify/instagram-scraper`; override `APIFY_ACTOR` in `.env` if needed.

## Edmonton shops to follow

Paste any of these studio accounts into **Add / edit artists**.

```text
pansypoke.co
somethingcool_tattoo
oddtattoostudio
tattooforest_ed
tattoosbystrangers
```
