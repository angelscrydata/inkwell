const seedLists = [{ id: "all", name: "All artists", handles: [] }];
let posts = [];

const feedWidthVersion = 3;
let state = { lists: seedLists, active: "all", activeView: "all", activeTag: null, artistTags: {}, savedPosts: [], starredArtists: [], pages: {}, columns: 3, feedWidth: 0, feedWidthVersion, sidebarWidth: 0, hiddenArtists: [], blackAndWhite: false };
let persistQueue = Promise.resolve();
const $ = (selector) => document.querySelector(selector);
const listNav = $("#listNav");
const feed = $("#feed");
let artistsExpanded = false;
let artistSearch = "";
let starredOnly = false;
let untaggedOnly = false;
const artistDownloadQueue = [];
const queuedArtists = new Set();
let activeArtistDownloads = 0;
const maxConcurrentArtistDownloads = 3;
let refreshRun = null;
let startingManualRefresh = false;
let manualRefreshAvailableAt = 0;
let refreshCooldownTimer;
let lastRefresh = null;
const pendingPosts = new Map();
let loadingOlderPosts = false;

function postJson(path, body) {
  return fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-inkwell-request": "1" },
    body
  });
}

async function loadState() {
  const [stateResponse, postsResponse] = await Promise.all([
    fetch("/api/state", { cache: "no-store" }),
    fetch("/api/posts", { cache: "no-store" })
  ]);
  if (!stateResponse.ok) throw new Error("Could not load data/state.json");
  state = await stateResponse.json();
  const allHandles = [...new Set((state.lists || []).flatMap((list) => list.handles || []).map(cleanHandle).filter(Boolean))];
  state.lists = [{ id: "all", name: "All artists", handles: allHandles }];
  state.active = "all";
  state.savedPosts ||= [];
  state.starredArtists = Array.isArray(state.starredArtists)
    ? [...new Set(state.starredArtists.filter((handle) => allHandles.includes(handle)))]
    : [];
  state.hiddenArtists ||= [];
  state.artistTags ||= {};
  state.pages ||= {};
  state.artistSort = state.artistSort === "recent" ? "recent" : "alphabetical";
  artistsExpanded = state.activeView === "artist" || Boolean(state.artistFilter);
  state.activeView ||= state.artistFilter ? "artist" : "all";
  const urlPage = readPageFromUrl();
  if (urlPage !== null) setCurrentPage(urlPage);
  state.activeTag ||= null;
  state.blackAndWhite ??= false;
  state.sidebarWidth ||= 0;
  state.columns ||= 3;
  if (state.feedWidthVersion !== feedWidthVersion) {
    state.feedWidth = 0;
    state.feedWidthVersion = feedWidthVersion;
  }
  if (postsResponse.ok) {
    const imported = (await postsResponse.json()).filter((post) => post.imageUrl);
    const importedIds = new Set(imported.map((post) => post.id));
    posts = [...imported, ...posts.filter((post) => !importedIds.has(post.id))];
  }
  await persist();
}

function persist() {
  const snapshot = JSON.stringify(state);
  persistQueue = persistQueue.catch(() => {}).then(async () => {
    const response = await postJson("/api/state", snapshot);
    if (!response.ok) throw new Error("Could not save data/state.json");
  });
  return persistQueue;
}
function activeList() { return state.lists.find((list) => list.id === state.active) || state.lists[0]; }
function mergePosts(incoming) {
  const ids = new Set(incoming.map((post) => post.id));
  posts = [...incoming, ...posts.filter((post) => !ids.has(post.id))];
}

function openView(view, value = null) {
  const previousView = currentViewKey();
  state.activeView = view;
  state.activeTag = view === "tag" ? value : null;
  state.artistFilter = view === "artist" ? value : null;
  if (previousView === currentViewKey()) return;
  render();
  persist();
  jumpToFeed(".feed-heading");
}
function artistName(handle) { return posts.find((post) => post.handle === handle)?.name || `@${handle}`; }
function renderAvatar(avatar, handle, name = handle) {
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = Array.from(name.trim().replace(/^@/, "") || handle)[0]?.toUpperCase() || "";
  const candidates = [...new Set(posts.filter((post) => post.handle === handle && post.avatarUrl).map((post) => post.avatarUrl))];
  const urls = [
    ...candidates.filter((url) => url.startsWith("/data/media/")),
    ...candidates.filter((url) => !url.startsWith("/data/media/")).slice(0, 1)
  ];
  if (!urls.length) return;
  const image = document.createElement("img");
  image.alt = "";
  image.loading = "lazy";
  image.addEventListener("error", () => {
    if (urls.length) image.src = urls.shift();
    else image.remove();
  });
  image.src = urls.shift();
  avatar.append(image);
}
function cleanTag(value) {
  return value
    .trim()
    .replace(/^#+/, "")
    .replace(/[^a-zA-Z0-9._ -]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}
function allTags() { return [...new Set(Object.values(state.artistTags).flat())].sort((a, b) => a.localeCompare(b)); }
function tagsForArtist(handle) { return state.artistTags[handle] || []; }
const postsPerPage = 24;
function currentViewKey() {
  if (state.activeView === "artist") return `artist:${state.artistFilter || ""}`;
  if (state.activeView === "tag") return `tag:${state.activeTag || ""}`;
  return state.activeView || "all";
}
function currentPage() { return Math.max(1, Number(state.pages[currentViewKey()]) || 1); }
function setCurrentPage(page) { state.pages[currentViewKey()] = Math.max(1, Number(page) || 1); }
function resetCurrentPage() { setCurrentPage(1); }
function readPageFromUrl() {
  const value = new URL(window.location.href).searchParams.get("page");
  if (value === null) return null;
  const page = Number(value);
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(page) ? page : 1;
}
function writePageToUrl(page, method = "replaceState") {
  const url = new URL(window.location.href);
  if (page === 1) url.searchParams.delete("page");
  else url.searchParams.set("page", String(page));
  if (url.href !== window.location.href) window.history[method](window.history.state, "", url);
}
function effectiveColumnCount() {
  if (window.innerWidth <= 520) return 1;
  if (window.innerWidth <= 850) return Math.min(2, state.columns);
  return state.columns;
}

function renderLists() {
  listNav.innerHTML = "";
  const list = activeList();
  const group = document.createElement("div");
  group.className = "list-group";
  const button = document.createElement("button");
  const expanded = artistsExpanded;
  button.className = `list-item${state.activeView === "all" ? " active" : ""}`;
  button.innerHTML = `All artists <span class="list-count">${list.handles.length}</span>`;
  button.addEventListener("click", () => openView("all"));
  listNav.append(button);

  const artistToggle = document.createElement("button");
  artistToggle.type = "button";
  artistToggle.className = "rail-section rail-disclosure";
  artistToggle.textContent = "Browse your artists";
  artistToggle.setAttribute("aria-expanded", String(expanded));
  artistToggle.setAttribute("aria-controls", "artistDirectory");
  artistToggle.addEventListener("click", () => {
    artistsExpanded = !artistsExpanded;
    artistNav.hidden = !artistsExpanded;
    artistToggle.setAttribute("aria-expanded", String(artistsExpanded));
  });
  group.append(artistToggle);

  const search = document.createElement("input");
  search.type = "search";
  search.className = "artist-search";
  search.placeholder = "Search artists";
  search.setAttribute("aria-label", "Search artists by name or handle");
  search.value = artistSearch;
  group.append(search);

  const artistNav = document.createElement("div");
  artistNav.className = "artist-subnav";
  artistNav.id = "artistDirectory";
  artistNav.hidden = !expanded;
  const tools = document.createElement("div");
  tools.className = "artist-subnav-tools";
  const stars = document.createElement("button");
  stars.type = "button";
  stars.className = "artist-directory-filter starred-filter";
  stars.textContent = "Starred only";
  stars.setAttribute("aria-pressed", String(starredOnly));
  stars.addEventListener("click", () => {
    starredOnly = !starredOnly;
    stars.setAttribute("aria-pressed", String(starredOnly));
    filterArtists();
  });
  const untagged = document.createElement("button");
  untagged.type = "button";
  untagged.className = "artist-directory-filter";
  untagged.textContent = "Untagged only";
  untagged.setAttribute("aria-pressed", String(untaggedOnly));
  untagged.addEventListener("click", () => {
    untaggedOnly = !untaggedOnly;
    untagged.setAttribute("aria-pressed", String(untaggedOnly));
    filterArtists();
  });
  const allVisible = list.handles.every((handle) => !state.hiddenArtists.includes(handle));
  const toggleAll = document.createElement("button");
  toggleAll.type = "button";
  toggleAll.textContent = allVisible ? "uncheck all" : "check all";
  toggleAll.title = "Change feed visibility for the whole artist library";
  toggleAll.addEventListener("click", () => {
    state.hiddenArtists = allVisible
      ? [...new Set([...state.hiddenArtists, ...list.handles])]
      : state.hiddenArtists.filter((handle) => !list.handles.includes(handle));
    persist();
    render();
  });
  const sort = document.createElement("select");
  sort.setAttribute("aria-label", "Sort artists");
  sort.innerHTML = '<option value="alphabetical">A–Z</option><option value="recent">Recently added</option>';
  sort.value = state.artistSort;
  sort.addEventListener("change", () => {
    state.artistSort = sort.value;
    persist();
    renderLists();
    listNav.querySelector("select").focus({ preventScroll: true });
  });
  tools.append(sort, stars, untagged, toggleAll);
  artistNav.append(tools);

  // The library stores handles in the order they were added.
  const handles = [...list.handles];
  if (state.artistSort === "recent") handles.reverse();
  else handles.sort((a, b) => a.localeCompare(b));
  const starred = new Set(state.starredArtists);
  handles.sort((a, b) => Number(starred.has(b)) - Number(starred.has(a)));
  const rows = handles.map((handle) => {
    const choice = document.createElement("div");
    choice.className = `artist-choice${state.activeView === "artist" && state.artistFilter === handle ? " active" : ""}`;
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !state.hiddenArtists.includes(handle);
    checkbox.setAttribute("aria-label", `Show @${handle} in All artists`);
    checkbox.addEventListener("change", () => {
      state.hiddenArtists = checkbox.checked
        ? state.hiddenArtists.filter((item) => item !== handle)
        : [...new Set([...state.hiddenArtists, handle])];
      persist();
      render();
    });
    const avatar = document.createElement("span");
    avatar.className = "mini-avatar";
    renderAvatar(avatar, handle);
    const artistButton = document.createElement("button");
    artistButton.type = "button";
    artistButton.className = "artist-view-button";
    const displayName = artistName(handle);
    artistButton.title = `${displayName} · @${handle}`;
    artistButton.innerHTML = `<span>${escapeHtml(displayName)}</span>${displayName === `@${handle}` ? "" : `<small>@${escapeHtml(handle)}</small>`}`;
    artistButton.addEventListener("click", () => openView("artist", handle));
    artistButton.prepend(avatar);
    const star = document.createElement("button");
    const isStarred = starred.has(handle);
    star.type = "button";
    star.className = "artist-star mark-button";
    star.dataset.handle = handle;
    star.setAttribute("aria-label", `Star @${handle}`);
    star.setAttribute("aria-pressed", String(isStarred));
    star.title = isStarred ? "Remove artist star" : "Star artist";
    star.addEventListener("click", () => {
      state.starredArtists = isStarred ? state.starredArtists.filter((item) => item !== handle) : [...state.starredArtists, handle];
      persist();
      renderLists();
      const target = starredOnly && isStarred
        ? listNav.querySelector(".starred-filter")
        : listNav.querySelector(`.artist-star[data-handle="${CSS.escape(handle)}"]`);
      target?.focus({ preventScroll: true });
    });
    choice.append(artistButton, star, checkbox);
    artistNav.append(choice);
    return { choice, handle, displayName };
  });
  const noMatches = document.createElement("p");
  noMatches.className = "artist-search-empty";
  noMatches.setAttribute("role", "status");
  artistNav.append(noMatches);

  function filterArtists() {
    const query = artistSearch.trim().replace(/^@/, "").toLowerCase();
    let visible = 0;
    for (const { choice, handle, displayName } of rows) {
      const matches = (!starredOnly || starred.has(handle))
        && (!untaggedOnly || tagsForArtist(handle).length === 0)
        && (handle.includes(query) || displayName.toLowerCase().includes(query));
      choice.hidden = !matches;
      if (matches) visible += 1;
    }
    noMatches.hidden = visible > 0;
    if (!list.handles.length) noMatches.textContent = "No artists yet.";
    else if (query) noMatches.textContent = "No artists match your search.";
    else if (starredOnly && untaggedOnly) noMatches.textContent = "No starred artists without tags.";
    else if (untaggedOnly) noMatches.textContent = "All artists have tags.";
    else if (starredOnly) noMatches.textContent = "No starred artists yet.";
  }
  search.addEventListener("input", () => {
    artistSearch = search.value;
    artistsExpanded = true;
    artistNav.hidden = false;
    artistToggle.setAttribute("aria-expanded", "true");
    filterArtists();
  });
  filterArtists();
  group.append(artistNav);

  const favorites = document.createElement("button");
  favorites.className = `list-item${state.activeView === "favorites" ? " active" : ""}`;
  const favoriteCount = posts.filter((post) => state.savedPosts.includes(post.id)).length;
  favorites.innerHTML = `Favourites <span class="list-count">${favoriteCount}</span>`;
  favorites.addEventListener("click", () => openView("favorites"));
  listNav.append(favorites);

  const tagHeading = document.createElement("p");
  tagHeading.className = "rail-section";
  tagHeading.textContent = "All tags";
  listNav.append(tagHeading);
  const tagNav = document.createElement("div");
  tagNav.className = "tag-nav";
  const tags = allTags();
  if (!tags.length) {
    const empty = document.createElement("span");
    empty.className = "form-note";
    empty.textContent = "Tag an artist to start.";
    tagNav.append(empty);
  }
  tags.forEach((tag) => {
    const tagButton = document.createElement("button");
    tagButton.type = "button";
    tagButton.className = state.activeView === "tag" && state.activeTag === tag ? "active" : "";
    const count = list.handles.filter((handle) => tagsForArtist(handle).includes(tag)).length;
    const label = document.createElement("span");
    label.textContent = `#${tag}`;
    const countLabel = document.createElement("span");
    countLabel.className = "list-count";
    countLabel.textContent = count;
    tagButton.append(label, countLabel);
    tagButton.addEventListener("click", () => openView("tag", tag));
    tagNav.append(tagButton);
  });
  listNav.append(tagNav);
  listNav.append(group);
}

function renderFeed() {
  const list = activeList();
  const query = $("#searchInput").value.trim().toLowerCase();
  const flashOnly = $("#flashOnly").checked;
  const dateFrom = $("#dateFrom").value;
  const dateTo = $("#dateTo").value;
  const selectedArtist = state.activeView === "artist" && list.handles.includes(state.artistFilter) ? state.artistFilter : null;
  const enabledHandles = list.handles.filter((handle) => !state.hiddenArtists.includes(handle));
  const taggedHandles = state.activeView === "tag"
    ? list.handles.filter((handle) => tagsForArtist(handle).includes(state.activeTag))
    : list.handles;
  const visible = posts
    .filter((post) => list.handles.includes(post.handle))
    .filter((post) => !selectedArtist || post.handle === selectedArtist)
    .filter((post) => state.activeView !== "tag" || taggedHandles.includes(post.handle))
    .filter((post) => state.activeView !== "favorites" || state.savedPosts.includes(post.id))
    .filter((post) => selectedArtist || state.activeView === "favorites" || enabledHandles.includes(post.handle))
    .filter((post) => !flashOnly || /flash/i.test(post.caption))
    .filter((post) => !dateFrom || new Date(post.date) >= new Date(`${dateFrom}T00:00:00`))
    .filter((post) => !dateTo || new Date(post.date) <= new Date(`${dateTo}T23:59:59`))
    .filter((post) => !query || `${post.name} ${post.handle} ${post.caption} ${post.tags}`.toLowerCase().includes(query))
    .sort((a, b) => new Date(b.date) - new Date(a.date) || a.id.localeCompare(b.id));

  const totalPages = Math.max(1, Math.ceil(visible.length / postsPerPage));
  const page = Math.min(currentPage(), totalPages);
  if (page !== currentPage()) setCurrentPage(page);
  writePageToUrl(page);
  const pagePosts = visible.slice((page - 1) * postsPerPage, page * postsPerPage);
  updateRefreshResult(pagePosts);

  const title = selectedArtist
    ? artistName(selectedArtist)
    : state.activeView === "favorites"
      ? "favourites"
      : state.activeView === "tag"
        ? `#${state.activeTag}`
        : list.name;
  $("#listKicker").textContent = selectedArtist
    ? `ARTIST / @${selectedArtist}`
    : state.activeView === "favorites"
      ? "SAVED POSTS /"
      : state.activeView === "tag"
        ? "ARTIST TAG /"
        : "ARTIST LIBRARY /";
  const titleLink = $("#listTitle");
  titleLink.textContent = title;
  if (selectedArtist) {
    titleLink.href = `https://www.instagram.com/${encodeURIComponent(selectedArtist)}/`;
    titleLink.target = "_blank";
    titleLink.rel = "noopener noreferrer";
    titleLink.classList.add("artist-profile-link");
    titleLink.setAttribute("aria-label", `${title}, open @${selectedArtist} on Instagram`);
    titleLink.title = `Open @${selectedArtist} on Instagram`;
  } else {
    titleLink.removeAttribute("href");
    titleLink.removeAttribute("target");
    titleLink.removeAttribute("rel");
    titleLink.removeAttribute("aria-label");
    titleLink.removeAttribute("title");
    titleLink.classList.remove("artist-profile-link");
  }
  const artistCount = selectedArtist ? 1 : new Set(visible.map((post) => post.handle)).size;
  $("#listSummary").textContent = `${artistCount} artist${artistCount === 1 ? "" : "s"} · ${visible.length} post${visible.length === 1 ? "" : "s"} loaded · chronological`;
  renderArtistTagEditor(selectedArtist);
  const columnCount = effectiveColumnCount();
  renderedColumnCount = columnCount;
  feed.style.setProperty("--render-columns", columnCount);
  feed.dataset.columns = columnCount;
  feed.classList.toggle("show-color", !state.blackAndWhite);
  $("#blackAndWhite").checked = state.blackAndWhite;
  document.querySelectorAll(".width-control button[data-columns]").forEach((button) => {
    const active = Number(button.dataset.columns) === state.columns;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  feed.innerHTML = "";
  const masonryColumns = Array.from({ length: columnCount }, () => {
    const column = document.createElement("div");
    column.className = "masonry-column";
    feed.append(column);
    return column;
  });
  pagePosts.forEach((post) => {
    const card = $("#postTemplate").content.firstElementChild.cloneNode(true);
    card.classList.toggle("is-flash", post.flash);
    card.style.setProperty("--ratio", post.ratio);
    const artwork = card.querySelector(".tattoo-art");
    const imageUrls = Array.isArray(post.imageUrls) && post.imageUrls.length ? post.imageUrls : [post.imageUrl].filter(Boolean);
    let imageIndex = 0;
    const carouselControls = card.querySelector(".carousel-controls");
    const carouselCount = card.querySelector(".carousel-count");
    const showImage = () => {
      artwork.style.setProperty("--art", `url("${imageUrls[imageIndex]}")`);
      carouselCount.textContent = `${imageIndex + 1} / ${imageUrls.length}`;
    };
    showImage();
    if (imageUrls.length > 1) {
      carouselControls.hidden = false;
      card.querySelector(".carousel-prev").addEventListener("click", () => {
        imageIndex = (imageIndex - 1 + imageUrls.length) % imageUrls.length;
        showImage();
      });
      card.querySelector(".carousel-next").addEventListener("click", () => {
        imageIndex = (imageIndex + 1) % imageUrls.length;
        showImage();
      });
    }
    const postLink = card.querySelector(".art-link");
    if (post.permalink) {
      postLink.href = post.permalink;
      postLink.setAttribute("aria-label", `Open @${post.handle} post on Instagram`);
    } else {
      postLink.removeAttribute("href");
    }
    const videoLink = card.querySelector(".video-link");
    const isVideo = post.isVideo || /\/reel\//i.test(post.permalink || "");
    if (isVideo && post.permalink) {
      videoLink.hidden = false;
      videoLink.href = post.permalink;
      videoLink.setAttribute("aria-label", `Play @${post.handle} video on Instagram`);
    }
    card.querySelector(".artist-name").textContent = post.name;
    card.querySelector(".handle").textContent = `@${post.handle}`;
    const profileLink = card.querySelector(".artist-profile-link");
    profileLink.href = `https://www.instagram.com/${post.handle}/`;
    profileLink.setAttribute("aria-label", `Open @${post.handle} on Instagram`);
    const avatar = card.querySelector(".avatar");
    renderAvatar(avatar, post.handle, post.name);
    const time = card.querySelector("time");
    time.dateTime = post.date;
    time.textContent = relativeDate(post.date);
    card.querySelector(".caption").textContent = post.caption;
    card.querySelector(".tags").textContent = post.tags;
    const save = card.querySelector(".save-button");
    const updateSave = (saved) => {
      save.setAttribute("aria-pressed", String(saved));
      save.title = saved ? "Remove from favourites" : "Save to favourites";
    };
    updateSave(state.savedPosts.includes(post.id));
    save.addEventListener("click", async () => {
      const wasSaved = state.savedPosts.includes(post.id);
      state.savedPosts = wasSaved ? state.savedPosts.filter((id) => id !== post.id) : [...state.savedPosts, post.id];
      const nowSaved = !wasSaved;
      updateSave(nowSaved);
      renderLists();
      if (state.activeView === "favorites" && !nowSaved) {
        renderFeed();
      }
      await persist();
    });
    const shortestColumn = masonryColumns.reduce((shortest, column) => column.scrollHeight < shortest.scrollHeight ? column : shortest);
    shortestColumn.append(card);
  });
  const emptyState = $("#emptyState");
  emptyState.hidden = visible.length > 0;
  if (visible.length === 0) {
    emptyState.querySelector("h2").textContent = state.activeView === "favorites" ? "No favourites yet" : list.handles.length ? "No cached posts here" : "No artists yet";
    emptyState.querySelector("p").textContent = state.activeView === "favorites"
      ? "Click the heart beneath any post to save it here."
      : list.handles.length
        ? "Try another artist, clear the filters, or load more posts."
      : instagramAuthenticated
        ? "Use “Add / edit artists” to fetch a real public Instagram account."
        : "Connect Instagram to start adding artists.";
  }

  const pagination = $("#pagination");
  pagination.hidden = visible.length <= postsPerPage;
  const jump = $("#pageJump");
  jump.hidden = pagination.hidden;
  const picker = $("#pagePicker");
  if (!jump.hidden && picker.options.length !== totalPages) {
    picker.replaceChildren(...Array.from({ length: totalPages }, (_, index) => new Option(String(index + 1))));
  }
  picker.value = String(page);
  $("#pageTotal").textContent = totalPages;
  $("#pageStatus").textContent = `Page ${page} of ${totalPages}`;
  $("#previousPageButton").disabled = page <= 1;
  $("#nextPageButton").disabled = page >= totalPages;
}

function renderArtistTagEditor(handle) {
  const editor = $("#artistTagEditor");
  editor.hidden = !handle;
  if (!handle) return;
  const chips = $("#artistTagChips");
  chips.innerHTML = "";
  tagsForArtist(handle).forEach((tag) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.textContent = `#${tag}`;
    chip.title = `Remove #${tag}`;
    chip.addEventListener("click", () => {
      state.artistTags[handle] = tagsForArtist(handle).filter((item) => item !== tag);
      if (!state.artistTags[handle].length) delete state.artistTags[handle];
      persist();
      render();
    });
    chips.append(chip);
  });
}

function applyFeedWidth() {
  const shell = $(".feed-shell");
  const available = Math.max(520, window.innerWidth - shell.getBoundingClientRect().left);
  const requested = Number(state.feedWidth) || 0;
  const mobile = window.matchMedia("(max-width: 850px)").matches;
  const paddingRight = Number.parseFloat(getComputedStyle(shell).paddingRight) || 0;
  const desiredHandleInset = Math.min(700, Math.max(180, window.innerWidth * .20));
  const defaultInset = Math.max(0, desiredHandleInset - paddingRight);
  const defaultWidth = Math.max(520, available - defaultInset);
  const width = mobile ? available : requested ? Math.min(available, Math.max(520, requested)) : defaultWidth;
  shell.style.maxWidth = mobile ? "none" : `${width}px`;
  shell.classList.toggle("narrow-feed", width < 980);
  const handle = $("#feedResizeHandle");
  handle.setAttribute("aria-valuemax", String(Math.round(available)));
  handle.setAttribute("aria-valuenow", String(Math.round(width)));
  handle.setAttribute("aria-valuetext", requested ? `${Math.round(width)} pixels wide` : "Default width");
}

function applySidebarWidth() {
  const mobile = window.matchMedia("(max-width: 850px)").matches;
  const requested = Number(state.sidebarWidth) || 0;
  const width = Math.min(520, Math.max(190, requested || 0));
  if (mobile || !requested) {
    document.documentElement.style.removeProperty("--sidebar-width");
  } else {
    document.documentElement.style.setProperty("--sidebar-width", `${width}px`);
  }
  const actual = mobile ? 0 : Math.round($(".sidebar").getBoundingClientRect().width);
  const handle = $("#sidebarResizeHandle");
  handle.setAttribute("aria-valuenow", String(actual));
  handle.setAttribute("aria-valuetext", requested ? `${actual} pixels wide` : "Default width");
}

function render() { applySidebarWidth(); applyFeedWidth(); renderLists(); renderFeed(); }
function relativeDate(value) {
  const days = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 86400000));
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${days}d ago`;
}
function escapeHtml(value) { const div = document.createElement("div"); div.textContent = value; return div.innerHTML; }
function cleanHandle(value) { return value.trim().replace(/^@/, "").replace(/[^a-zA-Z0-9._]/g, "").toLowerCase(); }

$("#searchInput").addEventListener("input", () => { resetCurrentPage(); renderFeed(); });
$("#flashOnly").addEventListener("change", () => { resetCurrentPage(); renderFeed(); });
$("#blackAndWhite").addEventListener("change", (event) => {
  state.blackAndWhite = event.currentTarget.checked;
  persist();
  feed.classList.toggle("show-color", !state.blackAndWhite);
});
$("#dateFrom").addEventListener("change", () => { resetCurrentPage(); renderFeed(); });
$("#dateTo").addEventListener("change", () => { resetCurrentPage(); renderFeed(); });
$("#clearDates").addEventListener("click", () => {
  $("#dateFrom").value = "";
  $("#dateTo").value = "";
  resetCurrentPage();
  renderFeed();
});
document.querySelectorAll(".width-control button[data-columns]").forEach((button) => {
  button.addEventListener("click", () => {
    state.columns = Number(button.dataset.columns);
    persist();
    renderFeed();
  });
});

function goToPage(page, fromHistory = false) {
  setCurrentPage(page);
  if (!fromHistory) writePageToUrl(currentPage(), "pushState");
  renderFeed();
  persist();
  jumpToFeed();
}

function jumpToFeed(selector = ".feed-body") {
  const section = $(selector);
  section.focus({ preventScroll: true });
  section.scrollIntoView({ block: "start" });
}

$("#previousPageButton").addEventListener("click", () => goToPage(currentPage() - 1));
$("#nextPageButton").addEventListener("click", () => goToPage(currentPage() + 1));
$("#pagePicker").addEventListener("change", (event) => goToPage(Number(event.target.value)));
window.addEventListener("popstate", () => goToPage(readPageFromUrl() ?? 1, true));

$(".brand").addEventListener("click", (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  state.activeView = "all";
  state.activeTag = null;
  state.artistFilter = null;
  $("#searchInput").value = "";
  $("#flashOnly").checked = false;
  $("#dateFrom").value = "";
  $("#dateTo").value = "";
  resetCurrentPage();
  render();
  persist();
  window.scrollTo({ top: 0 });
});

const feedResizeHandle = $("#feedResizeHandle");
let resizingFeed = false;

feedResizeHandle.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  resizingFeed = true;
  state.feedWidthVersion = feedWidthVersion;
  feedResizeHandle.classList.add("dragging");
  feedResizeHandle.setPointerCapture(event.pointerId);
  document.body.style.userSelect = "none";
  document.body.style.cursor = "col-resize";
});

feedResizeHandle.addEventListener("pointermove", (event) => {
  if (!resizingFeed) return;
  const shell = $(".feed-shell");
  const left = shell.getBoundingClientRect().left;
  const paddingRight = Number.parseFloat(getComputedStyle(shell).paddingRight) || 0;
  state.feedWidth = Math.round(event.clientX - left + paddingRight);
  applyFeedWidth();
});

function finishFeedResize() {
  if (!resizingFeed) return;
  resizingFeed = false;
  feedResizeHandle.classList.remove("dragging");
  document.body.style.userSelect = "";
  document.body.style.cursor = "";
  persist();
}

feedResizeHandle.addEventListener("pointerup", finishFeedResize);
feedResizeHandle.addEventListener("pointercancel", finishFeedResize);
feedResizeHandle.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const current = $(".feed-shell").getBoundingClientRect().width;
  state.feedWidthVersion = feedWidthVersion;
  state.feedWidth = current + (event.key === "ArrowRight" ? 20 : -20);
  applyFeedWidth();
  persist();
});

const sidebarResizeHandle = $("#sidebarResizeHandle");
let resizingSidebar = false;

sidebarResizeHandle.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  resizingSidebar = true;
  sidebarResizeHandle.classList.add("dragging");
  sidebarResizeHandle.setPointerCapture(event.pointerId);
  document.body.style.userSelect = "none";
  document.body.style.cursor = "col-resize";
});

sidebarResizeHandle.addEventListener("pointermove", (event) => {
  if (!resizingSidebar) return;
  state.sidebarWidth = Math.round(Math.min(520, Math.max(190, event.clientX)));
  applySidebarWidth();
  applyFeedWidth();
});

function finishSidebarResize() {
  if (!resizingSidebar) return;
  resizingSidebar = false;
  sidebarResizeHandle.classList.remove("dragging");
  document.body.style.userSelect = "";
  document.body.style.cursor = "";
  persist();
}

sidebarResizeHandle.addEventListener("pointerup", finishSidebarResize);
sidebarResizeHandle.addEventListener("pointercancel", finishSidebarResize);
sidebarResizeHandle.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const current = $(".sidebar").getBoundingClientRect().width;
  state.sidebarWidth = Math.min(520, Math.max(190, current + (event.key === "ArrowRight" ? 10 : -10)));
  applySidebarWidth();
  applyFeedWidth();
  persist();
});

window.addEventListener("resize", () => {
  applySidebarWidth();
  applyFeedWidth();
  if (effectiveColumnCount() !== renderedColumnCount) renderFeed();
});

async function loadMorePosts() {
  if (loadingOlderPosts || queuedArtists.size) return;
  const list = activeList();
  const selectedArtist = state.activeView === "artist" && list.handles.includes(state.artistFilter) ? state.artistFilter : null;
  const handles = selectedArtist
    ? [selectedArtist]
    : state.activeView === "tag"
      ? list.handles.filter((handle) => tagsForArtist(handle).includes(state.activeTag) && !state.hiddenArtists.includes(handle))
      : state.activeView === "favorites"
        ? [...new Set(posts.filter((post) => state.savedPosts.includes(post.id)).map((post) => post.handle))]
        : list.handles.filter((handle) => !state.hiddenArtists.includes(handle));
  const button = $("#loadMoreButton");
  const status = $("#loadMoreStatus");
  if (handles.length === 0) { status.textContent = "Check at least one artist first."; return; }
  const toValue = $("#dateTo").value;
  const upperBound = toValue ? new Date(`${toValue}T00:00:00`) : null;
  if (upperBound) upperBound.setDate(upperBound.getDate() + 1);
  const oldestByHandle = new Map();
  for (const post of posts) {
    if (!handles.includes(post.handle)) continue;
    const date = Date.parse(post.date);
    if (!Number.isFinite(date) || (upperBound && date >= upperBound.getTime())) continue;
    oldestByHandle.set(post.handle, Math.min(date, oldestByHandle.get(post.handle) ?? date));
  }
  const beforeByHandle = Object.fromEntries(handles.map((handle) => {
    const oldest = oldestByHandle.get(handle);
    return [handle, oldest === undefined ? upperBound?.toISOString() || "" : new Date(oldest).toISOString()];
  }));
  const after = $("#dateFrom").value ? new Date(`${$("#dateFrom").value}T00:00:00`).toISOString() : "";
  loadingOlderPosts = true;
  updateDownloadStatus();
  button.textContent = "Loading…";
  status.textContent = `Fetching older posts for ${handles.length} artist${handles.length === 1 ? "" : "s"}…`;
  try {
    const response = await postJson("/api/instagram/load-more", JSON.stringify({ handles, beforeByHandle, after, limit: 12 }));
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not load more posts");
    mergePosts(result.posts);
    render();
    const failures = result.errors?.length || 0;
    status.textContent = `Cached ${result.posts.length} more post${result.posts.length === 1 ? "" : "s"}.${failures ? ` No posts returned for ${failures} artist${failures === 1 ? "" : "s"}.` : ""}`;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    loadingOlderPosts = false;
    runArtistDownloads();
    updateDownloadStatus();
    button.textContent = "Load more posts";
  }
}

$("#loadMoreButton").addEventListener("click", loadMorePosts);
let instagramAuthenticated = false;
let instagramBrowsers = [];
let startupRefreshStarted = false;
let renderedColumnCount = 0;

async function refreshConnectionStatus() {
  const status = await (await fetch("/api/instagram/status", { cache: "no-store" })).json();
  $("#connectionStatus").textContent = status.authenticated
    ? `Using ${status.browser || "browser"} profile ${status.profile || "Default"}`
    : "Not connected yet";
  $("#connectInstagramButton").textContent = status.authenticated ? "Update browser session" : "Use this browser session";
  instagramAuthenticated = status.authenticated;
  $("#manageButton").innerHTML = status.authenticated
    ? '<span aria-hidden="true">+</span><span>Add / edit artists</span>'
    : '<span aria-hidden="true">+</span><span>Connect Instagram</span>';
  $("#manageButton").classList.toggle("connect-action", !status.authenticated);
  $("#instagramSettingsButton").hidden = !status.authenticated;
  const emptyState = $("#emptyState");
  if (!emptyState.hidden && activeList().handles.length === 0) {
    emptyState.querySelector("p").textContent = status.authenticated
      ? "Use “Add / edit artists” to fetch a real public Instagram account."
      : "Connect Instagram to start adding artists.";
  }
  if (status.authenticated && !startupRefreshStarted) {
    startupRefreshStarted = true;
    if (!queuedArtists.size && activeList().handles.length) startRefresh(false);
  }
  return status;
}

function renderBrowserProfiles(preferredProfile = "") {
  const browser = instagramBrowsers.find((item) => item.id === $("#instagramBrowser").value);
  const profileSelect = $("#instagramBrowserProfile");
  profileSelect.replaceChildren(...(browser?.profiles || []).map((profile) => new Option(profile.name, profile.id)));
  if (preferredProfile && [...profileSelect.options].some((option) => option.value === preferredProfile)) profileSelect.value = preferredProfile;
}

async function loadBrowserSettings() {
  const response = await fetch("/api/instagram/browsers", { cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not inspect browser profiles");
  instagramBrowsers = result.browsers || [];
  const browserSelect = $("#instagramBrowser");
  browserSelect.replaceChildren(...instagramBrowsers.map((browser) => new Option(browser.name, browser.id)));
  const preferredBrowser = instagramBrowsers.some((browser) => browser.id === result.selectedBrowser)
    ? result.selectedBrowser
    : instagramBrowsers[0]?.id;
  if (preferredBrowser) browserSelect.value = preferredBrowser;
  renderBrowserProfiles(result.selectedProfile);
}

async function openInstagramSettings() {
  $("#instagramDialog").showModal();
  $("#connectionActivity").textContent = "";
  try {
    await Promise.all([refreshConnectionStatus(), loadBrowserSettings()]);
  } catch {
    $("#connectionStatus").textContent = "Could not read connection status";
  }
}

$("#instagramBrowser").addEventListener("change", () => renderBrowserProfiles());
$("#instagramSettingsButton").addEventListener("click", openInstagramSettings);

$("#settingsButton").addEventListener("click", () => $("#aboutDialog").showModal());
$("#connectInstagramButton").addEventListener("click", async () => {
  const button = $("#connectInstagramButton");
  button.disabled = true;
  $("#connectionActivity").textContent = "Checking the selected browser profile…";
  try {
    const response = await postJson("/api/instagram/browser", JSON.stringify({
      browser: $("#instagramBrowser").value,
      profile: $("#instagramBrowserProfile").value
    }));
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not use that browser profile");
    await refreshConnectionStatus();
    $("#connectionActivity").textContent = "Connected. No password or two-factor code is needed.";
  } catch (error) {
    $("#connectionActivity").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
$("#manageButton").addEventListener("click", async () => {
  try {
    await refreshConnectionStatus();
  } catch {
    instagramAuthenticated = false;
  }
  if (!instagramAuthenticated) {
    openInstagramSettings();
    return;
  }
  openManage();
});
document.querySelectorAll(".dialog-close").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});
function openManage() {
  $("#manageTitle").textContent = "Add artists";
  setArtistStatus("");
  renderArtistChips(); $("#manageDialog").showModal();
}
function renderArtistChips() {
  const wrap = $("#artistChips"); wrap.innerHTML = "";
  [...activeList().handles].sort((a, b) => a.localeCompare(b)).forEach((handle) => {
    const chip = document.createElement("button"); chip.type = "button"; chip.className = "artist-chip"; chip.textContent = `@${handle}`;
    chip.title = "Remove artist"; chip.addEventListener("click", async () => {
      activeList().handles = activeList().handles.filter((item) => item !== handle);
      state.starredArtists = state.starredArtists.filter((item) => item !== handle);
      delete state.artistTags[handle];
      if (state.artistFilter === handle) {
        state.artistFilter = null;
        state.activeView = "all";
      }
      renderArtistChips(); render();
      try { await persist(); setArtistStatus(`@${handle} removed and saved.`); }
      catch { setArtistStatus("Could not save the artist library.", true); }
    });
    wrap.append(chip);
  });
}

function setArtistStatus(message, error = false) {
  const status = $("#artistStatus");
  status.textContent = message;
  status.classList.toggle("error", error);
}

function updateDownloadStatus() {
  const busy = Boolean(queuedArtists.size || loadingOlderPosts);
  updateRefreshButton();
  $("#loadMoreButton").disabled = busy;
  $("#refreshArtistsButton").textContent = refreshRun ? "Checking for posts…" : "Find new posts";
  if (refreshRun) {
    const progress = $("#refreshProgress");
    progress.max = refreshRun.total;
    progress.value = refreshRun.completed;
    progress.hidden = false;
    $("#refreshMessage").textContent = `Checking artists · ${refreshRun.completed} of ${refreshRun.total}`;
    $("#refreshBanner").hidden = false;
    $("#dismissRefresh").hidden = true;
  } else if (queuedArtists.size) {
    setArtistStatus(`Downloading posts for ${queuedArtists.size} artist${queuedArtists.size === 1 ? "" : "s"}…`);
  }
}

function updateRefreshButton() {
  clearTimeout(refreshCooldownTimer);
  const remaining = manualRefreshAvailableAt - Date.now();
  const button = $("#refreshArtistsButton");
  const status = $("#refreshArtistsStatus");
  button.disabled = Boolean(queuedArtists.size || loadingOlderPosts || startingManualRefresh || remaining > 0);
  if (remaining <= 0) {
    if (status.dataset.cooldown) {
      status.textContent = "";
      delete status.dataset.cooldown;
    }
    return;
  }

  const minutes = Math.ceil(remaining / 60_000);
  const message = remaining < 60_000 ? "Ready in under 1 min" : `Ready in ${minutes} min`;
  if (status.textContent !== message) status.textContent = message;
  status.dataset.cooldown = "true";
  const untilNextMinute = remaining % 60_000 || 60_000;
  refreshCooldownTimer = setTimeout(updateRefreshButton, untilNextMinute + 1);
}

async function fetchAndCacheArtist(handle, quiet, force, refresh) {
  try {
    const response = await postJson("/api/instagram", JSON.stringify({ handle, force }));
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not fetch Instagram posts");
    if (refresh) {
      const existingIds = new Set(posts.map((post) => post.id));
      for (const post of result.posts) {
        if (!existingIds.has(post.id)) pendingPosts.set(post.id, post);
      }
    } else {
      mergePosts(result.posts);
    }
    const canonicalHandle = result.posts[0]?.handle || result.handle || handle;
    if (canonicalHandle !== handle && activeList().handles.includes(handle)) {
      activeList().handles = [...new Set(activeList().handles.map((item) => item === handle ? canonicalHandle : item))];
      state.hiddenArtists = [...new Set(state.hiddenArtists.map((item) => item === handle ? canonicalHandle : item))];
      state.starredArtists = [...new Set(state.starredArtists.map((item) => item === handle ? canonicalHandle : item))];
      if (state.artistTags[handle]) {
        state.artistTags[canonicalHandle] = [...new Set([...tagsForArtist(canonicalHandle), ...state.artistTags[handle]])];
        delete state.artistTags[handle];
      }
      if (state.artistFilter === handle) state.artistFilter = canonicalHandle;
      await persist();
    }
    if (!refresh) {
      renderArtistChips();
      render();
    }
    if (!quiet) setArtistStatus(`@${canonicalHandle} is ready with ${result.posts.length} post${result.posts.length === 1 ? "" : "s"}.`);
    return true;
  } catch (error) {
    if (!quiet) setArtistStatus(`Could not finish @${handle}: ${error.message}`, true);
    return false;
  }
}

function finishRefresh() {
  const { failures, total, manual } = refreshRun;
  refreshRun = null;
  const existingIds = new Set(posts.map((post) => post.id));
  const handles = new Set(activeList().handles);
  const incoming = [...pendingPosts.values()].filter((post) => handles.has(post.handle) && !existingIds.has(post.id));
  pendingPosts.clear();
  lastRefresh = { failures, total, ids: new Set(incoming.map((post) => post.id)) };
  $("#refreshProgress").hidden = true;
  $("#refreshBanner").hidden = !(manual || incoming.length || failures);
  $("#dismissRefresh").hidden = false;
  if (incoming.length) {
    mergePosts(incoming);
    render();
  } else {
    updateRefreshResult([]);
  }
}

function updateRefreshResult(pagePosts) {
  if (!lastRefresh) return;
  const { failures, total, ids } = lastRefresh;
  const count = ids.size;
  const onPage = pagePosts.filter((post) => ids.has(post.id)).length;
  const result = `${count} new post${count === 1 ? "" : "s"} loaded`;
  const pageNote = onPage < count ? ` · ${onPage} on this page` : "";
  const failureNote = failures ? ` · ${failures} artist${failures === 1 ? "" : "s"} couldn’t be checked` : "";
  const message = failures === total
    ? "Couldn’t check Instagram. Check your connection and try again."
    : `${result}${pageNote}${failureNote}`;
  const status = $("#refreshMessage");
  if (status.textContent !== message) status.textContent = message;
}

function runArtistDownloads() {
  if (loadingOlderPosts) return;
  while (activeArtistDownloads < maxConcurrentArtistDownloads && artistDownloadQueue.length) {
    const { handle, quiet, force, refresh } = artistDownloadQueue.shift();
    activeArtistDownloads += 1;
    updateDownloadStatus();
    fetchAndCacheArtist(handle, quiet, force, refresh).then((succeeded) => {
      if (refreshRun && refresh) {
        refreshRun.completed += 1;
        if (!succeeded) refreshRun.failures += 1;
        if (refreshRun.completed === refreshRun.total) finishRefresh();
      }
    }).finally(() => {
      activeArtistDownloads -= 1;
      queuedArtists.delete(handle);
      runArtistDownloads();
      updateDownloadStatus();
    });
  }
}

function enqueueArtistDownload(handle, quiet = false, force = false, refresh = false) {
  if (queuedArtists.has(handle)) return;
  queuedArtists.add(handle);
  artistDownloadQueue.push({ handle, quiet, force, refresh });
  runArtistDownloads();
  updateDownloadStatus();
}

function startRefresh(manual) {
  const listHandles = activeList().handles;
  if (!listHandles.length) {
    $("#refreshArtistsStatus").textContent = "Add an artist first";
    return;
  }
  const handles = listHandles.filter((handle) => !queuedArtists.has(handle));
  if (!handles.length) return;
  $("#refreshArtistsStatus").textContent = "";
  lastRefresh = null;
  refreshRun = { total: handles.length, completed: 0, failures: 0, manual };
  handles.forEach((handle) => enqueueArtistDownload(handle, true, manual, true));
}

$("#refreshArtistsButton").addEventListener("click", async () => {
  if ($("#refreshArtistsButton").disabled) return;
  const status = $("#refreshArtistsStatus");
  if (!activeList().handles.length) {
    status.textContent = "Add an artist first";
    return;
  }
  startingManualRefresh = true;
  updateRefreshButton();
  try {
    const response = await postJson("/api/instagram/refresh");
    if (!response.ok && response.status !== 429) throw new Error("Couldn’t start refresh");
    ({ availableAt: manualRefreshAvailableAt } = await response.json());
    if (response.ok && !refreshRun) startRefresh(true);
  } catch {
    status.textContent = "Couldn’t start refresh";
  } finally {
    startingManualRefresh = false;
    updateRefreshButton();
  }
});
$("#dismissRefresh").addEventListener("click", () => {
  lastRefresh = null;
  $("#refreshBanner").hidden = true;
  $(".feed-body").focus({ preventScroll: true });
});
async function addArtist() {
  const input = $("#manageForm textarea[name=handle]");
  const handles = [...new Set(input.value.split(/[\s,]+/).map(cleanHandle).filter(Boolean))];
  if (!handles.length) {
    setArtistStatus("Paste at least one Instagram handle first.", true);
    input.focus();
    return;
  }
  const existing = new Set(activeList().handles);
  const added = handles.filter((handle) => !existing.has(handle));
  activeList().handles = [...new Set([...activeList().handles, ...handles])];
  state.hiddenArtists = state.hiddenArtists.filter((handle) => !handles.includes(handle));
  state.activeView = "all";
  state.activeTag = null;
  state.artistFilter = null;
  artistsExpanded = true;
  input.value = "";
  renderArtistChips();
  render();
  await persist();
  handles.forEach((handle) => enqueueArtistDownload(handle));
  setArtistStatus(added.length
    ? `Added ${added.length} artist${added.length === 1 ? "" : "s"}. Downloads are running in the background.`
    : "Those artists are already in your library. Refreshing them now.");
  input.focus();
}

$("#addArtistButton").addEventListener("click", addArtist);
$("#manageForm textarea[name=handle]").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); addArtist(); }
});
$("#doneManageButton").addEventListener("click", () => $("#manageDialog").close());

function addTagToCurrentArtist() {
  const handle = state.activeView === "artist" ? state.artistFilter : null;
  const input = $("#artistTagInput");
  const tag = cleanTag(input.value);
  if (!handle || !tag) return;
  state.artistTags[handle] = [...new Set([...tagsForArtist(handle), tag])].sort((a, b) => a.localeCompare(b));
  input.value = "";
  persist();
  render();
  input.focus();
}

$("#addArtistTagButton").addEventListener("click", addTagToCurrentArtist);
$("#artistTagInput").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    addTagToCurrentArtist();
  }
});

try {
  await loadState();
  render();
  fetch("/api/instagram/refresh", { cache: "no-store" }).then(async (response) => {
    if (!response.ok) return;
    const { availableAt } = await response.json();
    manualRefreshAvailableAt = Math.max(manualRefreshAvailableAt, availableAt);
    updateRefreshButton();
  }).catch(() => {});
  refreshConnectionStatus().catch(() => {});
} catch (error) {
  console.error(error);
  render();
}
