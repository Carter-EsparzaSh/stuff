// sections.js
// Renders the "Recent Websites" and "Favorite Websites" sections on the new
// tab page and handles adding/deleting favorites and the collapsible state.

const api = (typeof browser !== "undefined") ? browser : chrome;

// ---------- helpers ----------

function hostnameOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (e) {
    return url;
  }
}

// Ensure a user-entered URL has a scheme so links and favicons work.
function normalizeUrl(raw) {
  const value = (raw || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return "https://" + value;
}

// Deterministic pastel color for a string, used for letter-avatar fallbacks.
function colorFor(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = text.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 70%, 55%)`;
}

// Build a favicon element: tries a favicon service, falls back to a letter avatar.
function buildFavicon(url, title) {
  const host = hostnameOf(url);
  const letter = (title || host || "?").trim().charAt(0).toUpperCase() || "?";

  const fallback = document.createElement("span");
  fallback.className = "favicon favicon-letter";
  fallback.textContent = letter;
  fallback.style.background = colorFor(host || title || "?");

  const img = document.createElement("img");
  img.className = "favicon";
  img.alt = "";
  img.loading = "lazy";
  img.width = 24;
  img.height = 24;
  img.referrerPolicy = "no-referrer";
  img.src = "https://www.google.com/s2/favicons?domain=" +
    encodeURIComponent(host) + "&sz=64";
  img.addEventListener("error", () => {
    if (img.parentNode) img.parentNode.replaceChild(fallback, img);
  });

  return img;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

// ---------- Recent Websites ----------

async function renderRecent() {
  const list = document.getElementById("recent-list");
  const empty = document.getElementById("recent-empty");
  if (!list) return;

  const stored = await api.storage.local.get("recentSites");
  const sites = Array.isArray(stored.recentSites) ? stored.recentSites : [];

  clear(list);

  if (sites.length === 0) {
    if (empty) empty.style.display = "block";
    return;
  }
  if (empty) empty.style.display = "none";

  for (const site of sites) {
    list.appendChild(buildSiteRow(site, { favorite: false }));
  }
}

// ---------- Favorite Websites ----------

async function getFavorites() {
  const stored = await api.storage.local.get("favorites");
  return Array.isArray(stored.favorites) ? stored.favorites : [];
}

async function renderFavorites() {
  const list = document.getElementById("favorites-list");
  const empty = document.getElementById("favorites-empty");
  if (!list) return;

  const favorites = await getFavorites();
  clear(list);

  if (favorites.length === 0) {
    if (empty) empty.style.display = "block";
    return;
  }
  if (empty) empty.style.display = "none";

  favorites.forEach((fav, index) => {
    list.appendChild(buildSiteRow(fav, { favorite: true, index }));
  });
}

async function addFavorite(name, url) {
  const cleanUrl = normalizeUrl(url);
  if (!cleanUrl) return false;
  const title = (name || "").trim() || hostnameOf(cleanUrl);

  const favorites = await getFavorites();
  favorites.push({ title, url: cleanUrl, time: Date.now() });
  await api.storage.local.set({ favorites });
  return true;
}

async function deleteFavorite(index) {
  const favorites = await getFavorites();
  if (index < 0 || index >= favorites.length) return;
  favorites.splice(index, 1);
  await api.storage.local.set({ favorites });
}

// ---------- shared row builder ----------

function buildSiteRow(site, opts) {
  const li = document.createElement("li");
  li.className = "site-row";

  const link = document.createElement("a");
  link.className = "site-link";
  link.href = site.url;
  link.title = site.url;

  link.appendChild(buildFavicon(site.url, site.title));

  const text = document.createElement("span");
  text.className = "site-text";

  const titleEl = document.createElement("span");
  titleEl.className = "site-title";
  titleEl.textContent = site.title || hostnameOf(site.url);

  const urlEl = document.createElement("span");
  urlEl.className = "site-url";
  urlEl.textContent = site.url;

  text.appendChild(titleEl);
  text.appendChild(urlEl);
  link.appendChild(text);
  li.appendChild(link);

  if (opts.favorite) {
    const del = document.createElement("button");
    del.className = "delete-btn";
    del.type = "button";
    del.title = "Remove from favorites";
    del.setAttribute("aria-label", "Remove from favorites");
    del.textContent = "×"; // ×
    del.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await deleteFavorite(opts.index);
      renderFavorites();
    });
    li.appendChild(del);
  }

  return li;
}

// ---------- collapsible ----------

async function initCollapsible() {
  const toggle = document.getElementById("recent-toggle");
  const section = document.getElementById("recent-section");
  if (!toggle || !section) return;

  const stored = await api.storage.local.get("recentCollapsed");
  const collapsed = stored.recentCollapsed === true;
  setCollapsed(section, toggle, collapsed);

  toggle.addEventListener("click", async () => {
    const nowCollapsed = !section.classList.contains("collapsed");
    setCollapsed(section, toggle, nowCollapsed);
    await api.storage.local.set({ recentCollapsed: nowCollapsed });
  });
}

function setCollapsed(section, toggle, collapsed) {
  section.classList.toggle("collapsed", collapsed);
  toggle.setAttribute("aria-expanded", String(!collapsed));
  toggle.textContent = collapsed ? "▸" : "▾"; // ▸ / ▾
}

// ---------- wiring ----------

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("favorite-form");
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nameInput = document.getElementById("fav-name");
      const urlInput = document.getElementById("fav-url");
      const ok = await addFavorite(nameInput.value, urlInput.value);
      if (ok) {
        nameInput.value = "";
        urlInput.value = "";
        renderFavorites();
      } else {
        urlInput.focus();
      }
    });
  }

  initCollapsible();
  renderRecent();
  renderFavorites();
});

// Live-update the recent list when the background script records a new visit.
api.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  if (changes.recentSites) renderRecent();
  if (changes.favorites) renderFavorites();
});
