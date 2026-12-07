<p align="center">
  <img src="assets/heart-eye-logo.png" width="88" alt="">
</p>

<h1 align="center">The Inkwell</h1>

<p align="center"><em>a non-instagram instagram tattoo feed</em></p>

<p align="center">
  <a href="#browse-the-feed">Browse the feed</a> &nbsp;✦&nbsp;
  <a href="#run-it-locally">Run it locally</a> &nbsp;✦&nbsp;
  <a href="#connect-instagram">Connect Instagram</a>
</p>

A little tattoo scrapbook that runs on your computer. Follow artists, shops, and collectives, then flip through their work newest first.

![The Inkwell’s three-column feed with the artist sidebar open](docs/feed.jpg)

## Browse the feed

- **Build your library.** Search artists by name or handle, sort A–Z or by Recently added, and star the accounts you want at the top. Checkboxes control which accounts appear in **All artists**.
- **Save what catches your eye.** Heart a post to save it in **Favourites**. Add tags like `blackwork` or `fine line` from any artist’s page, or click their name to open their Instagram profile.
- **Find the flash.** Search captions, pick a date range, or turn on **Flash only** to see posts with “flash” in the caption. Set the feed to one to four columns. Click the heart logo to go back to the newest posts.
- **Refresh at your pace.** **Find new posts** checks in the background. Click **Update feed** when you’re ready, or use **Load more posts** to go further back.

![The Inkwell with Flash only enabled and a filtered collection of tattoo designs](docs/flash.jpg)

*The feed and Flash only previews use sample accounts and AI-generated tattoo artwork.*

## Run it locally

You’ll need [Node.js 22.9 or newer](https://nodejs.org/api/cli.html#--env-file-if-existsfile). Set up the Python environment once in the project folder.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install gallery-dl browser-cookie3
```

Start the app from the same folder.

```bash
npm start
```

Open [http://localhost:4173](http://localhost:4173). On macOS, you can also run `./scripts/install-macos-launcher.sh` and double-click **The Inkwell** on your Desktop.

## Connect Instagram

Choose **Connect Instagram** in the sidebar and select a browser profile where you’re already signed in. The local fetcher, `gallery-dl`, uses that session to fetch public posts. Enter your Instagram credentials in Instagram itself.

Paste handles into **Add / edit artists**, one per line. Accounts appear in your library straight away, and posts download for up to three accounts at a time, even after you close the dialog.

### What stays on your computer

Your library, tags, stars, favourites, and layout live in `data/state.json`. Post metadata, media, and fetch timestamps go into `data/posts.json`, `data/media/`, and `data/cache.json`. Git ignores the cache.

The app saves the selected browser and profile in the ignored `.env` file. A typical configuration looks like this.

```text
INSTAGRAM_SOURCE=gallery-dl
INSTAGRAM_BROWSER=comet
INSTAGRAM_BROWSER_PROFILE=Default
INSTAGRAM_CACHE_HOURS=24
```

On startup, the app checks artists in the background and reuses results fetched within the last 24 hours by default.

<details>
<summary>Optional Apify setup</summary>

Apify can fetch recent public posts as an alternative to `gallery-dl`. The Inkwell still expects a connected browser session, and **Load more posts** uses the local fetcher.

1. Create an [Apify account](https://console.apify.com/).
2. Open [Apify Settings → Integrations](https://console.apify.com/settings/integrations) and copy your personal API token.
3. After connecting Instagram in the app, add these values to `.env` in the project folder.

   ```text
   INSTAGRAM_SOURCE=apify
   APIFY_TOKEN=your_token_here
   ```

4. Restart `npm start`, then use **Add / edit artists** in the app.

Keep the API token in the ignored `.env` file. The default actor is `apify/instagram-scraper`. Set `APIFY_ACTOR` in `.env` to override it.

</details>
