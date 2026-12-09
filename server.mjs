import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, realpath, rename, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = await realpath(fileURLToPath(new URL("./", import.meta.url)));
const port = Number(process.env.PORT || 4173);
const stateFile = join(root, "data", "state.json");
const postsFile = join(root, "data", "posts.json");
const cacheFile = join(root, "data", "cache.json");
const mediaDirectory = join(root, "data", "media");
const execFileAsync = promisify(execFile);
const staticFiles = new Set([
  "/index.html",
  "/app.js",
  "/styles.css",
  "/assets/heart-eye-logo.png",
  "/assets/inkwell-icon.png",
  "/assets/fonts/pirata-one-400.ttf",
]);
const mediaPath = /^\/data\/media\/[\w-][\w.-]*\.(?:jpe?g|png|webp)$/i;
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".ttf": "font/ttf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};
let postsWriteQueue = Promise.resolve();
let cacheWriteQueue = Promise.resolve();
const manualRefreshCooldownMs = 5 * 60_000;
let manualRefreshAvailableAt = 0;

function sendJson(response, status, value) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "cross-origin-resource-policy": "same-origin",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

function allowsApiRequest(request, origin) {
  const { origin: requestOrigin, "sec-fetch-site": fetchSite } = request.headers;
  if (requestOrigin !== undefined && requestOrigin !== origin) return false;
  if (fetchSite !== undefined && fetchSite !== "same-origin" && fetchSite !== "none") return false;
  if (request.method === "GET" || request.method === "HEAD") return true;

  // Cross-origin browser requests need a preflight to send this header.
  return requestOrigin === origin && request.headers["x-inkwell-request"] === "1";
}

async function readRequestBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 1_000_000) throw new Error("Request too large");
  }
  return body;
}

async function readJsonFile(file, fallback) {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch { return fallback; }
}

function safeId(value) {
  return String(value || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, "-");
}

async function readMediaPaths() {
  const files = await readdir(mediaDirectory).catch(() => []);
  return new Set(files.map((file) => `/data/media/${file}`));
}

function cachedImagePath(id, localFiles) {
  const base = `/data/media/${safeId(id)}`;
  return ["jpg", "png", "webp"].map((ext) => `${base}.${ext}`).find((url) => localFiles.has(url));
}

async function readCachedPosts() {
  const [posts, localFiles] = await Promise.all([
    readJsonFile(postsFile, []),
    readMediaPaths()
  ]);
  const avatars = new Map(posts
    .filter((post) => localFiles.has(post.avatarUrl))
    .map((post) => [post.handle, post.avatarUrl]));
  for (const { handle } of posts) {
    if (!handle || avatars.has(handle)) continue;
    avatars.set(handle, cachedImagePath(`avatar-${handle}`, localFiles));
  }
  return posts.map((post) => ({ ...post, avatarUrl: avatars.get(post.handle) || post.avatarUrl }));
}

async function cacheImage(remoteUrl, id, { localOnly = false } = {}) {
  if (!remoteUrl) return null;
  const response = await fetch(remoteUrl, { signal: AbortSignal.timeout(15_000) });
  const contentType = response.headers.get("content-type") || "";
  if (!response.ok || (localOnly && !contentType.startsWith("image/"))) return localOnly ? null : remoteUrl;
  const extension = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  const filename = `${safeId(id)}.${extension}`;
  await mkdir(mediaDirectory, { recursive: true });
  await writeFile(join(mediaDirectory, filename), Buffer.from(await response.arrayBuffer()));
  return `/data/media/${filename}`;
}

async function normalizeInstagramItems(items, handle) {
  if (!Array.isArray(items) || items.length === 0) throw new Error(`No public posts found for @${handle}.`);
  const normalized = [];
  const cachedAvatars = new Map();
  const localFiles = await readMediaPaths();
  for (const item of items) {
    const id = safeId(item.id || item.shortCode || item.url);
    const remoteImage = item.displayUrl || item.imageUrl || item.thumbnailUrl || item.images?.[0];
    const childImages = Array.isArray(item.childPosts) ? item.childPosts.map((child) => child.displayUrl || child.imageUrl || child.thumbnailUrl).filter(Boolean) : [];
    const listedImages = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
    const remoteImages = [...new Set(listedImages.length > 1 ? listedImages : childImages.length > 1 ? childImages : [remoteImage].filter(Boolean))];
    if (remoteImages.length === 0) continue;
    const imageUrls = [];
    for (let offset = 0; offset < remoteImages.length; offset += 3) {
      const batch = await Promise.all(remoteImages.slice(offset, offset + 3).map(async (url, index) => {
        const mediaId = `${id}-${offset + index + 1}`;
        return cachedImagePath(mediaId, localFiles) || await cacheImage(url, mediaId).catch(() => url);
      }));
      imageUrls.push(...batch);
    }
    const normalizedHandle = (item.ownerUsername || item.username || handle).toLowerCase();
    const remoteAvatar = item.ownerProfilePicUrl || item.profilePicUrl || item.owner?.profilePicUrl;
    if (remoteAvatar && !cachedAvatars.has(normalizedHandle)) {
      const avatarId = `avatar-${normalizedHandle}`;
      cachedAvatars.set(normalizedHandle, cachedImagePath(avatarId, localFiles)
        || await cacheImage(remoteAvatar, avatarId, { localOnly: true }).catch(() => null));
    }
    normalized.push({
      id: `ig-${id}`,
      handle: normalizedHandle,
      name: item.ownerFullName || item.fullName || item.ownerUsername || handle,
      date: item.timestamp || item.takenAt || item.createdAt || new Date().toISOString(),
      caption: item.caption || "",
      tags: Array.isArray(item.hashtags) ? item.hashtags.slice(0, 3).join(" · ") : "instagram",
      flash: /\bflash\b/i.test(item.caption || ""),
      ratio: "4/5",
      imageUrl: imageUrls[0],
      imageUrls,
      isVideo: Boolean(item.isVideo || item.videoUrl || item.type === "Video" || item.productType === "clips"),
      avatarUrl: cachedAvatars.get(normalizedHandle) || null,
      permalink: item.url || `https://www.instagram.com/p/${item.shortCode || ""}/`
    });
  }

  if (normalized.length === 0) {
    const actorError = items.find((item) => item.error);
    const detail = actorError?.errorDescription || actorError?.error;
    throw new Error(detail ? `Instagram scraper returned no posts: ${detail}` : `No usable public posts found for @${handle}.`);
  }

  postsWriteQueue = postsWriteQueue.catch(() => {}).then(async () => {
    const existing = await readCachedPosts();
    const localAvatars = new Map(existing
      .filter((post) => post.avatarUrl?.startsWith("/data/media/"))
      .map((post) => [post.handle, post.avatarUrl]));
    for (const [artist, avatar] of cachedAvatars) {
      if (avatar) localAvatars.set(artist, avatar);
    }
    const ids = new Set(normalized.map((post) => post.id));
    const merged = [...normalized, ...existing.filter((post) => !ids.has(post.id))];
    merged.forEach((post) => {
      if (localAvatars.has(post.handle)) post.avatarUrl = localAvatars.get(post.handle);
    });
    await writeFile(`${postsFile}.tmp`, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
    await rename(`${postsFile}.tmp`, postsFile);
  });
  await postsWriteQueue;
  return normalized;
}

async function scrapeApify(handle, limit) {
  const token = process.env.APIFY_TOKEN;
  if (!token) {
    const error = new Error("Apify is not connected. Add APIFY_TOKEN to .env and restart the server.");
    error.status = 503;
    throw error;
  }
  const actor = process.env.APIFY_ACTOR || "apify~instagram-scraper";
  const postLimit = Math.max(1, Math.min(100, Number(limit || process.env.APIFY_POST_LIMIT || 12)));
  const endpoint = `https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items?timeout=180`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      directUrls: [`https://www.instagram.com/${handle}/`],
      resultsType: "posts",
      resultsLimit: postLimit,
      searchType: "user",
      searchLimit: 1,
      addParentData: true
    })
  });
  if (!response.ok) throw new Error(`Instagram scraper failed (${response.status}). Check the Apify run log.`);
  const items = await response.json();
  return normalizeInstagramItems(items, handle);
}

async function scrapeInstaloader(handle, { limit = 24, before = "", after = "" } = {}) {
  const python = join(root, ".venv", "bin", "python");
  const script = join(root, "scripts", "gallery-fetch.py");
  const args = [script, handle, "--limit", String(Math.max(1, Math.min(100, Number(limit) || 24)))];
  if (before) args.push("--before", before);
  if (after) args.push("--after", after);
  const localEnv = {};
  try {
    for (const line of (await readFile(join(root, ".env"), "utf8")).split(/\r?\n/)) {
      if (line && !line.trimStart().startsWith("#") && line.includes("=")) {
        const [key, ...parts] = line.split("=");
        localEnv[key.trim()] = parts.join("=").trim();
      }
    }
  } catch {}
  const env = { ...process.env, ...localEnv };
  try {
    const { stdout } = await execFileAsync(python, args, { cwd: root, env, maxBuffer: 20 * 1024 * 1024, timeout: 180_000 });
    const payload = JSON.parse(stdout);
    return normalizeInstagramItems(payload.posts.map((post) => ({
      ...post,
      ownerProfilePicUrl: post.ownerProfilePicUrl || payload.profile?.profilePicUrl
    })), handle);
  } catch (error) {
    const detail = `${error.stderr || ""}\n${error.message || ""}`;
    if (/ProfileNotExistsException/.test(detail)) {
      const exists = await publicInstagramProfileExists(handle);
      if (exists === true) {
        throw new Error(`@${handle} exists, but the selected browser session could not read its posts. Check the Instagram browser setting and try again.`);
      }
      if (exists === false) throw new Error(`Instagram could not find @${handle}. Check the spelling and try again.`);
      throw new Error(`Instagram would not let the local fetcher verify @${handle}. This does not necessarily mean the profile is missing; try again later.`);
    }
    if (/feedback_required|checkpoint_required|challenge_required/i.test(detail)) {
      throw new Error("Instagram temporarily blocked automated access for this session. Open Instagram in your browser, complete any security prompt, and try again later.");
    }
    if (/timed out/i.test(detail)) throw new Error("Instagram took too long to respond. Try again in a few minutes.");
    const lastLine = String(error.stderr || "").trim().split(/\r?\n/).at(-1);
    throw new Error(lastLine || "Instagram could not be reached through the selected browser session.");
  }
}

async function publicInstagramProfileExists(handle) {
  try {
    const response = await fetch(`https://www.instagram.com/${encodeURIComponent(handle)}/`, {
      headers: { "user-agent": "curl/8.7.1" },
      redirect: "follow"
    });
    if (response.status === 404) return false;
    if (!response.ok) return null;
    const html = await response.text();
    return html.includes(`instagram://user?username=${handle}`)
      || html.includes(`instagram.com/_u/${handle}/`)
      || html.includes(`&#064;${handle}`)
      || html.includes(`\\u0040${handle}`)
      || html.includes(`<link rel="canonical" href="https://www.instagram.com/${handle}/"`);
  } catch {
    return null;
  }
}

async function scrapeInstagram(handle, options = {}) {
  const source = (process.env.INSTAGRAM_SOURCE || "gallery-dl").toLowerCase();
  return source === "apify" ? scrapeApify(handle, options.limit) : scrapeInstaloader(handle, options);
}

async function getInstagramPosts(handle, force = false) {
  const cacheHours = Math.max(0, Number(process.env.INSTAGRAM_CACHE_HOURS || process.env.APIFY_CACHE_HOURS || 24));
  const cache = await readJsonFile(cacheFile, { artists: {} });
  cache.artists ||= {};
  const entry = cache.artists[handle];
  const fresh = entry && Date.now() - new Date(entry.fetchedAt).getTime() < cacheHours * 60 * 60 * 1000;

  if (!force && fresh) {
    const allPosts = await readCachedPosts();
    const ids = new Set(entry.postIds || []);
    const posts = allPosts.filter((post) => ids.has(post.id) && post.imageUrl);
    if (posts.length > 0) return { posts, cached: true, fetchedAt: entry.fetchedAt };
  }

  const connection = await getDownloadConnectionStatus();
  if (!connection.authenticated) {
    const error = new Error("Connect Instagram before fetching posts.");
    error.status = 401;
    throw error;
  }
  const initialLimit = Number(process.env.INSTAGRAM_POST_LIMIT || process.env.INSTALOADER_POST_LIMIT || process.env.APIFY_POST_LIMIT || 24);
  const posts = await scrapeInstagram(handle, { limit: initialLimit });
  const fetchedAt = new Date().toISOString();
  cacheWriteQueue = cacheWriteQueue.catch(() => {}).then(async () => {
    const latestCache = await readJsonFile(cacheFile, { artists: {} });
    latestCache.artists ||= {};
    latestCache.artists[handle] = { fetchedAt, postIds: posts.map((post) => post.id) };
    await writeFile(`${cacheFile}.tmp`, `${JSON.stringify(latestCache, null, 2)}\n`, "utf8");
    await rename(`${cacheFile}.tmp`, cacheFile);
  });
  await cacheWriteQueue;
  return { posts, cached: false, fetchedAt, source: process.env.INSTAGRAM_SOURCE || "gallery-dl" };
}

let downloadConnectionCheck;
function getDownloadConnectionStatus() {
  if (!downloadConnectionCheck) {
    downloadConnectionCheck = getInstagramStatus().finally(() => { downloadConnectionCheck = undefined; });
  }
  return downloadConnectionCheck;
}

async function getInstagramStatus() {
  try {
    const env = await readLocalEnv();
    const browser = env.INSTAGRAM_BROWSER || "";
    const profile = env.INSTAGRAM_BROWSER_PROFILE || "Default";
    if (!browser) return { source: "gallery-dl", authenticated: false, username: null };
    const { stdout } = await execFileAsync(join(root, ".venv", "bin", "python"), [join(root, "scripts", "instagram-browser.py"), "--browser", browser, "--profile", profile], { cwd: root, timeout: 30_000 });
    return { source: "gallery-dl", username: env.INSTAGRAM_USERNAME || null, ...JSON.parse(stdout) };
  } catch {
    return { source: "gallery-dl", authenticated: false, username: null };
  }
}

async function readLocalEnv() {
  const values = {};
  try {
    for (const line of (await readFile(join(root, ".env"), "utf8")).split(/\r?\n/)) {
      if (line && !line.trimStart().startsWith("#") && line.includes("=")) {
        const [key, ...parts] = line.split("=");
        values[key.trim()] = parts.join("=").trim();
      }
    }
  } catch {}
  return values;
}

async function updateLocalEnv(updates) {
  const envPath = join(root, ".env");
  let lines = [];
  try { lines = (await readFile(envPath, "utf8")).split(/\r?\n/); } catch {}
  const remaining = { ...updates };
  const output = lines.filter((line) => line !== "").map((line) => {
    const key = line.includes("=") && !line.trimStart().startsWith("#") ? line.split("=", 1)[0].trim() : "";
    if (!(key in remaining)) return line;
    const replacement = `${key}=${remaining[key]}`;
    delete remaining[key];
    return replacement;
  });
  for (const [key, value] of Object.entries(remaining)) output.push(`${key}=${value}`);
  await writeFile(envPath, `${output.join("\n")}\n`, { mode: 0o600 });
}

createServer(async (request, response) => {
  response.setHeader("x-frame-options", "DENY");
  const host = request.headers.host?.toLowerCase();
  const localPort = request.socket.localPort;
  const localHosts = [`localhost:${localPort}`, `127.0.0.1:${localPort}`];
  if (localPort === 80) localHosts.push("localhost", "127.0.0.1");
  if (!localHosts.includes(host) || !request.url?.startsWith("/")) {
    response.writeHead(400).end("Invalid local address");
    return;
  }
  const url = new URL(`http://${host}${request.url}`);
  if (url.pathname.startsWith("/api/") && !allowsApiRequest(request, url.origin)) {
    sendJson(response, 403, { error: "Open inkwell at its local address and reload the page." });
    return;
  }

  if (url.pathname === "/api/state") {
    try {
      if (request.method === "GET") {
        sendJson(response, 200, JSON.parse(await readFile(stateFile, "utf8")));
        return;
      }
      if (request.method === "POST") {
        const state = JSON.parse(await readRequestBody(request));
        if (!Array.isArray(state.lists) || typeof state.active !== "string") throw new Error("Invalid state");
        const temporaryFile = `${stateFile}.tmp`;
        await writeFile(temporaryFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
        await rename(temporaryFile, stateFile);
        sendJson(response, 200, { saved: true });
        return;
      }
      sendJson(response, 405, { error: "Method not allowed" });
    } catch (error) {
      sendJson(response, 400, { error: error.message });
    }
    return;
  }

  if (url.pathname === "/api/posts" && request.method === "GET") {
    sendJson(response, 200, await readCachedPosts());
    return;
  }

  if (url.pathname === "/api/instagram/status" && request.method === "GET") {
    sendJson(response, 200, await getInstagramStatus());
    return;
  }

  if (url.pathname === "/api/instagram/browsers" && request.method === "GET") {
    try {
      const env = await readLocalEnv();
      const { stdout } = await execFileAsync(join(root, ".venv", "bin", "python"), [join(root, "scripts", "instagram-browser.py"), "--list"], { cwd: root, timeout: 15_000 });
      sendJson(response, 200, { ...JSON.parse(stdout), selectedBrowser: env.INSTAGRAM_BROWSER || "", selectedProfile: env.INSTAGRAM_BROWSER_PROFILE || "Default" });
    } catch (error) {
      sendJson(response, 500, { error: "Could not inspect local browser profiles." });
    }
    return;
  }

  if (url.pathname === "/api/instagram/browser" && request.method === "POST") {
    try {
      const { browser, profile } = JSON.parse(await readRequestBody(request));
      if (!/^[a-z0-9_-]+$/i.test(browser || "") || !/^[a-zA-Z0-9 _.-]+$/.test(profile || "")) throw new Error("Choose a valid browser profile.");
      const { stdout } = await execFileAsync(join(root, ".venv", "bin", "python"), [join(root, "scripts", "instagram-browser.py"), "--browser", browser, "--profile", profile], { cwd: root, timeout: 30_000 });
      const status = JSON.parse(stdout);
      if (!status.authenticated) throw new Error("That browser profile is not logged into Instagram.");
      await updateLocalEnv({ INSTAGRAM_SOURCE: "gallery-dl", INSTAGRAM_BROWSER: browser, INSTAGRAM_BROWSER_PROFILE: profile });
      sendJson(response, 200, { saved: true, ...status });
    } catch (error) {
      const detail = String(error.stderr || error.message || "").trim().split(/\r?\n/).at(-1);
      sendJson(response, 400, { error: detail || "Could not use that browser profile." });
    }
    return;
  }

  if (url.pathname === "/api/instagram/login" && request.method === "POST") {
    try {
      await execFileAsync("open", [join(root, "Instagram Login.command")], { cwd: root, timeout: 10_000 });
      sendJson(response, 202, { launched: true });
    } catch (error) {
      sendJson(response, 500, { error: error.message || "Could not open the Instagram login window." });
    }
    return;
  }

  if (url.pathname === "/api/instagram/refresh") {
    if (request.method === "GET") {
      sendJson(response, 200, { availableAt: manualRefreshAvailableAt });
      return;
    }
    if (request.method === "POST") {
      const now = Date.now();
      if (now < manualRefreshAvailableAt) {
        response.setHeader("retry-after", Math.ceil((manualRefreshAvailableAt - now) / 1000));
        sendJson(response, 429, { availableAt: manualRefreshAvailableAt });
        return;
      }
      manualRefreshAvailableAt = now + manualRefreshCooldownMs;
      sendJson(response, 200, { availableAt: manualRefreshAvailableAt });
      return;
    }
    sendJson(response, 405, { error: "Method not allowed" });
    return;
  }

  if (url.pathname === "/api/instagram" && request.method === "POST") {
    try {
      const { handle, force = false } = JSON.parse(await readRequestBody(request));
      if (!/^[a-zA-Z0-9._]+$/.test(handle || "")) throw new Error("Invalid Instagram handle");
      const result = await getInstagramPosts(handle.toLowerCase(), Boolean(force));
      sendJson(response, 200, { handle: handle.toLowerCase(), ...result });
    } catch (error) {
      sendJson(response, error.status || 502, { error: error.message });
    }
    return;
  }

  if (url.pathname === "/api/instagram/load-more" && request.method === "POST") {
    try {
      const { handles, before = "", beforeByHandle, after = "", limit = 12 } = JSON.parse(await readRequestBody(request));
      const cleanHandles = [...new Set((handles || []).map((handle) => String(handle).toLowerCase()).filter((handle) => /^[a-zA-Z0-9._]+$/.test(handle)))].slice(0, 30);
      if (cleanHandles.length === 0) throw new Error("Choose at least one artist first.");
      const collected = [];
      const errors = [];
      for (const handle of cleanHandles) {
        try {
          collected.push(...await scrapeInstaloader(handle, { limit, before: beforeByHandle?.[handle] ?? before, after }));
        } catch (error) {
          errors.push({ handle, error: error.stderr?.trim() || error.message });
        }
      }
      if (collected.length === 0) throw new Error(errors[0]?.error || "No additional posts were found.");
      sendJson(response, 200, { posts: collected, errors, source: "gallery-dl" });
    } catch (error) {
      sendJson(response, 502, { error: error.message });
    }
    return;
  }

  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
  if (!staticFiles.has(pathname) && !mediaPath.test(pathname)) {
    response.writeHead(404).end("Not found");
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { allow: "GET, HEAD" }).end("Method not allowed");
    return;
  }
  try {
    const file = join(root, pathname.slice(1));
    if (await realpath(file) !== file) {
      response.writeHead(404).end("Not found");
      return;
    }
    const body = await readFile(file);
    response.writeHead(200, {
      "content-type": types[extname(file).toLowerCase()],
      "content-length": body.length,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`inkwell running at http://localhost:${port}`));
