import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = new URL("../", import.meta.url).pathname;
const postsFile = join(root, "data", "posts.json");
const mediaDirectory = join(root, "data", "media");
const token = process.env.APIFY_TOKEN;
const actor = process.env.APIFY_ACTOR || "apify~instagram-scraper";

if (!token) throw new Error("Add APIFY_TOKEN to .env first.");

function safeId(value) {
  return String(value).replace(/[^a-zA-Z0-9_-]/g, "-");
}

async function cacheImage(remoteUrl, filenameBase) {
  const response = await fetch(remoteUrl);
  if (!response.ok) throw new Error(`Could not download carousel image (${response.status}).`);
  const contentType = response.headers.get("content-type") || "image/jpeg";
  const extension = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  const filename = `${safeId(filenameBase)}.${extension}`;
  await writeFile(join(mediaDirectory, filename), Buffer.from(await response.arrayBuffer()));
  return `/data/media/${filename}`;
}

const endpoint = `https://api.apify.com/v2/acts/${actor}/runs/last/dataset/items?status=SUCCEEDED`;
const response = await fetch(endpoint, { headers: { authorization: `Bearer ${token}` } });
if (!response.ok) throw new Error(`Could not read the last Apify dataset (${response.status}).`);

const items = await response.json();
const posts = JSON.parse(await readFile(postsFile, "utf8"));
const itemsById = new Map(items.map((item) => [`ig-${safeId(item.id || item.shortCode || item.url)}`, item]));
let carouselCount = 0;
let imageCount = 0;

await mkdir(mediaDirectory, { recursive: true });
for (const post of posts) {
  const item = itemsById.get(post.id);
  if (!item) continue;
  const childImages = Array.isArray(item.childPosts) ? item.childPosts.map((child) => child.displayUrl || child.imageUrl || child.thumbnailUrl).filter(Boolean) : [];
  const listedImages = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
  const remoteImages = [...new Set(listedImages.length > 1 ? listedImages : childImages.length > 1 ? childImages : [item.displayUrl].filter(Boolean))];
  if (remoteImages.length === 0) continue;
  post.imageUrls = await Promise.all(remoteImages.map((url, index) => cacheImage(url, `${post.id.replace(/^ig-/, "")}-${index + 1}`)));
  post.imageUrl = post.imageUrls[0];
  const remoteAvatar = item.ownerProfilePicUrl || item.profilePicUrl || item.owner?.profilePicUrl;
  if (remoteAvatar) post.avatarUrl = await cacheImage(remoteAvatar, `avatar-${post.handle}`);
  imageCount += post.imageUrls.length;
  if (post.imageUrls.length > 1) carouselCount += 1;
}

await writeFile(postsFile, `${JSON.stringify(posts, null, 2)}\n`, "utf8");
console.log(`Imported ${imageCount} images across ${carouselCount} carousel posts from the existing Apify run.`);
