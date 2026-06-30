// sections.js
// Recent Websites -> full rows in the sidebar (collapsible).
// Favorite Websites -> add form stays in the sidebar (collapsible); the saved
// sites render as favicons under the search bar. Right-click a favicon (or use
// the hover ... button) to change its icon or remove it.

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

// Read a user-chosen image file and downscale it to a 64x64 PNG data URL so it
// stays small in extension storage.
function fileToIcon(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const size = 64;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const scale = Math.min(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL("image/png"));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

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

// Use a custom uploaded icon if present, otherwise the live favicon.
function buildChipIcon(fav) {
  if (fav.icon) {
    const img = document.createElement("img");
    img.className = "favicon";
    img.alt = "";
    img.src = fav.icon;
    return img;
  }
  return buildFavicon(fav.url, fav.title);
}

function buildFavChip(fav, index) {
  const chip = document.createElement("a");
  chip.className = "fav-chip";
  chip.href = fav.url;
  chip.title = (fav.title ? fav.title + " — " : "") + fav.url;
  chip.appendChild(buildChipIcon(fav));

  // Hover "..." button -> options menu (kept subtle so delete isn't one click).
  const more = document.createElement("button");
  more.className = "chip-menu-btn";
  more.type = "button";
  more.title = "Options";
  more.setAttribute("aria-label", "Favorite options");
  more.textContent = "⋯"; // horizontal ellipsis
  more.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const r = more.getBoundingClientRect();
    openChipMenu(r.left, r.bottom + 4, index, fav);
  });
  chip.appendChild(more);

  // Right-click also opens the menu.
  chip.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    openChipMenu(e.clientX, e.clientY, index, fav);
  });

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

async function setFavoriteIcon(index, dataUrl) {
  const favorites = await getFavorites();
  if (index < 0 || index >= favorites.length) return;
  favorites[index].icon = dataUrl;
  await api.storage.local.set({ favorites });
}

// ---------- favorite options menu + icon upload ----------

let chipMenuEl = null;
let iconFileInput = null;
let pendingIconIndex = -1;

function ensureFileInput() {
  if (iconFileInput) return iconFileInput;
  iconFileInput = document.createElement("input");
  iconFileInput.type = "file";
  iconFileInput.accept = "image/*";
  iconFileInput.style.display = "none";
  iconFileInput.addEventListener("change", async () => {
    const file = iconFileInput.files && iconFileInput.files[0];
    iconFileInput.value = "";
    if (!file || pendingIconIndex < 0) return;
    const idx = pendingIconIndex;
    pendingIconIndex = -1;
    try {
      const icon = await fileToIcon(file);
      await setFavoriteIcon(idx, icon);
    } catch (e) {
      console.error("icon upload failed:", e);
    }
  });
  document.body.appendChild(iconFileInput);
  return iconFileInput;
}

function pickIconFor(index) {
  ensureFileInput();
  pendingIconIndex = index;
  iconFileInput.click();
}

function closeChipMenu() {
  if (chipMenuEl) chipMenuEl.style.display = "none";
}

function ensureChipMenu() {
  if (chipMenuEl) return chipMenuEl;
  chipMenuEl = document.createElement("div");
  chipMenuEl.className = "chip-menu";
  chipMenuEl.style.display = "none";

  const change = document.createElement("button");
  change.type = "button";
  change.className = "chip-menu-item";
  change.textContent = "Change icon…";

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "chip-menu-item danger";
  remove.textContent = "Remove favorite";

  chipMenuEl.appendChild(change);
  chipMenuEl.appendChild(remove);
  document.body.appendChild(chipMenuEl);
  chipMenuEl._change = change;
  chipMenuEl._remove = remove;

  document.addEventListener("click", closeChipMenu);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeChipMenu(); });
  window.addEventListener("blur", closeChipMenu);
  return chipMenuEl;
}

function openChipMenu(x, y, index, fav) {
  const menu = ensureChipMenu();
  menu._change.onclick = (e) => {
    e.stopPropagation();
    closeChipMenu();
    pickIconFor(index);
  };
  menu._remove.onclick = async (e) => {
    e.stopPropagation();
    closeChipMenu();
    const name = fav.title || fav.url;
    if (window.confirm('Remove "' + name + '" from favorites?')) {
      await deleteFavorite(index);
    }
  };
  // Keep the menu on-screen.
  menu.style.display = "block";
  const mw = menu.offsetWidth || 160;
  const mh = menu.offsetHeight || 80;
  const left = Math.min(x, window.innerWidth - mw - 8);
  const top = Math.min(y, window.innerHeight - mh - 8);
  menu.style.left = Math.max(8, left) + "px";
  menu.style.top = Math.max(8, top) + "px";
}

// ---------- collapsible (shared by both panels) ----------

function setCollapsed(section, toggle, collapsed) {
  section.classList.toggle("collapsed", collapsed);
  toggle.classList.toggle("is-collapsed", collapsed);
  toggle.setAttribute("aria-expanded", String(!collapsed));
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
