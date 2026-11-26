import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const root = new URL("../", import.meta.url).pathname;
const python = join(root, ".venv", "bin", "python");
const fetcher = join(root, "scripts", "instaloader-fetch.py");
const postsFile = join(root, "data", "posts.json");
const stateFile = join(root, "data", "state.json");
const mediaDirectory = join(root, "data", "media");
const state = JSON.parse(await readFile(stateFile, "utf8"));
const posts = JSON.parse(await readFile(postsFile, "utf8"));
const handles = [...new Set(state.lists.flatMap((list) => list.handles))];
let imported = 0;

await mkdir(mediaDirectory, { recursive: true });
for (const handle of handles) {
  try {
    const { stdout } = await execFileAsync(python, [fetcher, handle, "--profile-only"], { cwd: root, env: process.env, maxBuffer: 2 * 1024 * 1024 });
    const profile = JSON.parse(stdout).profile;
    const response = await fetch(profile.profilePicUrl);
    if (!response.ok) continue;
    const filename = `avatar-${profile.username}.jpg`;
    await writeFile(join(mediaDirectory, filename), Buffer.from(await response.arrayBuffer()));
    posts.filter((post) => post.handle === profile.username).forEach((post) => {
      post.avatarUrl = `/data/media/${filename}`;
      if (!post.name || post.name === post.handle) post.name = profile.fullName || profile.username;
    });
    imported += 1;
  } catch (error) {
    console.warn(`Could not import @${handle}: ${error.message}`);
  }
}

await writeFile(postsFile, `${JSON.stringify(posts, null, 2)}\n`, "utf8");
console.log(`Imported ${imported} profile pictures.`);
