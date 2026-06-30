// sections.js
// Recent Websites -> full rows in the sidebar (collapsible).
// Favorite Websites -> add form stays in the sidebar (collapsible); the saved
// sites render as favicons under the search bar.

const api = (typeof browser !== "undefined") ? browser : chrome;

// ---------- helpers ----------

function hostnameOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return url; }
}

function normalizeUrl(raw) {
  const value = (raw || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return "https://" + value;
}

function colorFor(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = text.charCodeAt(i) + ((hash << 5) - hash);
  return `hsl(${Math.abs(hash) % 360}, 70%, 55%)`;
}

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
  img.src = "https://www.google.com/s2/favicons?domain=" + encodeURIComponent(host) + "&sz=64";
  img.addEventListener("error", () => {
    if (img.parentNode) img.parentNode.replaceChild(fallback, img);
  });
  return img;
}

function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

// ---------- Recent Websites (sidebar rows) ----------

function buildSiteRow(site) {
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
  return li;
}

async function renderRecent() {
  const list = document.getElementById("recent-list");
  const empty = document.getElementById("recent-empty");
  if (!list) return;
  const stored = await api.storage.local.get("recentSites");
  const sites = Array.isArray(stored.recentSites) ? stored.recentSites : [];
  clear(list);
  if (empty) empty.style.display = sites.length === 0 ? "block" : "none";
  for (const site of sites) list.appendChild(buildSiteRow(site));
}

// ---------- Favorite Websites (favicons under the search bar) ----------

async function getFavorites() {
  const stored = await api.storage.local.get("favorites");
  return Array.isArray(stored.favorites) ? stored.favorites : [];
}

function buildFavChip(fav, index) {
  const chip = document.createElement("a");
  chip.className = "fav-chip";
  chip.href = fav.url;
  chip.title = (fav.title ? fav.title + " — " : "") + fav.url;
  chip.appendChild(buildFavicon(fav.url, fav.title));

  const del = document.createElement("button");
  del.className = "chip-delete";
  del.type = "button";
  del.title = "Remove from favorites";
  del.setAttribute("aria-label", "Remove from favorites");
  del.textContent = "×";
  del.addEventListener("click", async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await deleteFavorite(index);
    renderFavorites();
  });
  chip.appendChild(del);
  return chip;
}

async function renderFavorites() {
  const bar = document.getElementById("favorites-bar");
  const empty = document.getElementById("favorites-empty");
  const favorites = await getFavorites();
  if (empty) empty.style.display = favorites.length === 0 ? "block" : "none";
  if (!bar) return;
  clear(bar);
  favorites.forEach((fav, index) => bar.appendChild(buildFavChip(fav, index)));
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

// ---------- collapsible (shared by both panels) ----------

function setCollapsed(section, toggle, collapsed) {
  section.classList.toggle("collapsed", collapsed);
  toggle.setAttribute("aria-expanded", String(!collapsed));
  toggle.textContent = collapsed ? "▸" : "▾"; // > / v
}

async function initCollapsible(sectionId, toggleId, storageKey) {
  const toggle = document.getElementById(toggleId);
  const section = document.getElementById(sectionId);
  if (!toggle || !section) return;
  const stored = await api.storage.local.get(storageKey);
  setCollapsed(section, toggle, stored[storageKey] === true);
  toggle.addEventListener("click", async () => {
    const nowCollapsed = !section.classList.contains("collapsed");
    setCollapsed(section, toggle, nowCollapsed);
    await api.storage.local.set({ [storageKey]: nowCollapsed });
  });
}

// ---------- wiring ----------

function wire() {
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

  initCollapsible("recent-section", "recent-toggle", "recentCollapsed");
  initCollapsible("favorites-section", "favorites-toggle", "favoritesCollapsed");
  renderRecent();
  renderFavorites();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", wire);
} else {
  wire();
}

api.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  if (changes.recentSites) renderRecent();
  if (changes.favorites) renderFavorites();
});
