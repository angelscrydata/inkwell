<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/heart-dark.svg">
    <img src="assets/heart-eye-logo.png" width="88" alt="">
  </picture>
</p>

<h1 align="center">inkwell</h1>

<p align="center"><em>a non-instagram instagram tattoo feed</em></p>

<p align="center">
  <a href="#browse-the-feed">Browse the feed</a> &nbsp;✦&nbsp;
  <a href="#run-it-locally">Run it locally</a> &nbsp;✦&nbsp;
  <a href="#connect-instagram">Connect Instagram</a>
</p>

A little tattoo scrapbook that runs on your computer. Follow artists, shops, and collectives, then flip through their work newest first.

![inkwell’s three-column feed with the artist sidebar open](docs/feed.jpg)

## Browse the feed

- **Build your library.** Search artists by name or handle, sort A–Z or by Recently added, and star the accounts you want at the top. **Untagged only** shows accounts you haven’t tagged yet. Checkboxes control which accounts appear in **All artists**.
- **Save what catches your eye.** Heart a post to save it in **Favourites**. Add tags like `blackwork` or `fine line` from any artist’s page, or click their name to open their Instagram profile.
- **Find the flash.** Search captions, pick a date range, or turn on **Flash only** to see posts with “flash” in the caption. Set the feed to one to four columns. Click the heart logo to go back to the newest posts.
- **Go further back.** Use the page picker above the posts or add `?page=9` to the app URL to jump ahead. **Load more posts** fetches older posts for the current view.

![Moth Room’s artist page in inkwell with custom tags and two flash tattoos](docs/artist.jpg)

*The feed and artist-page previews use sample accounts and AI-generated tattoo artwork.*

### Give the feed a minute

A refresh can take a couple of minutes, especially with a bigger library. The app checks up to three Instagram accounts at a time to keep requests manageable, then downloads images it doesn’t already have. The progress bar shows how many accounts it’s checked.

Open inkwell, click **Find new posts**, and leave the tab open while you do something else. The feed updates automatically when the check finishes. The bar shows how many new posts loaded and, if the counts differ, how many are on the page you’re viewing. You can keep browsing your cached posts while it checks.

Manual refreshes can start at most once every five minutes while inkwell is running. The button shows when the next check is available.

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

Open [http://localhost:4173](http://localhost:4173). On macOS, you can also run `./scripts/install-macos-launcher.sh` and double-click **inkwell** on your Desktop.

The launcher can also live in **Applications**. Running the installer again updates a moved copy linked to this project. If macOS asks for access to the project’s Documents folder on a cold start, choose **Allow** so the launcher can start the local server.

## Connect Instagram

Choose **Connect Instagram** in the sidebar and select a browser profile where you’re already signed in. Enter your password and two-factor code in Instagram itself.

Inkwell reads Instagram session cookies from the selected browser profile and passes them to the local fetcher, `gallery-dl`, in a temporary file. It deletes that file after each fetch during normal operation. These cookies carry your signed-in session, so use a copy of inkwell and dependencies you trust.

I’ve never run into any issues with Instagram at inkwell’s current fetch speed. Automated fetching can still trigger rate limits or account restrictions. See [Meta’s policy on automated collection](https://about.fb.com/news/2021/04/how-we-combat-scraping/).

Paste handles into **Add / edit artists**, one per line. Accounts appear in your library straight away, and posts download for up to three accounts at a time, even after you close the dialog.

### What stays on your computer

Your library, tags, stars, favourites, and layout live in `data/state.json`. Post metadata, media, and fetch timestamps go into `data/posts.json`, `data/media/`, and `data/cache.json`. Git ignores the cache.

The app saves the selected browser and profile in the ignored `.env` file. The server listens on `127.0.0.1`. It keeps `.env` private and checks that changes and fetch requests come from the app’s own browser origin. A typical configuration looks like this.

```text
INSTAGRAM_SOURCE=gallery-dl
INSTAGRAM_BROWSER=comet
INSTAGRAM_BROWSER_PROFILE=Default
INSTAGRAM_CACHE_HOURS=24
```

On startup, the app checks artists in the background and reuses results fetched within the last 24 hours by default.

<details>
<summary>Optional Apify setup</summary>

Apify can fetch recent public posts as an alternative to `gallery-dl`. inkwell still expects a connected browser session, and **Load more posts** uses the local fetcher.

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

## License

The inkwell code is [MIT licensed](LICENSE). The bundled Pirata One font is distributed under the [SIL Open Font License](assets/fonts/OFL-Pirata-One.txt).
