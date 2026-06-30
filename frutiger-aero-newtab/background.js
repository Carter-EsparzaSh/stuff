// background.js
// Records the most recently visited websites into extension local storage.
// Runs in the background and listens to the browser's history events so the
// "Recent Websites" list on the new tab page stays up to date automatically.

const MAX_RECENT = 15; // keep the list within the 10-15 range requested

// Cross-browser API handle (Firefox: browser, Chromium: chrome).
const api = (typeof browser !== "undefined") ? browser : chrome;

// Return a clean hostname to use as a fallback title when none is available.
function hostnameOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (e) {
    return url;
  }
}

// Only track normal web pages (skip about:, moz-extension:, file:, etc.).
function isTrackable(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

async function recordVisit(item) {
  try {
    const url = item && item.url;
    if (!isTrackable(url)) return;

    // Never record the extension's own pages.
    if (url.startsWith(api.runtime.getURL(""))) return;

    const stored = await api.storage.local.get("recentSites");
    const recentSites = Array.isArray(stored.recentSites) ? stored.recentSites : [];

    const title = (item.title && item.title.trim())
      ? item.title.trim()
      : hostnameOf(url);

    // Avoid duplicates: drop any existing entry for this URL, then add the
    // fresh one at the front (this "updates" the existing entry).
    const deduped = recentSites.filter((s) => s.url !== url);
    deduped.unshift({
      url: url,
      title: title,
      time: item.lastVisitTime || Date.now()
    });

    await api.storage.local.set({ recentSites: deduped.slice(0, MAX_RECENT) });
  } catch (e) {
    console.error("recordVisit failed:", e);
  }
}

// Fired whenever the user visits a page.
api.history.onVisited.addListener(recordVisit);

// Some visits fire before the page <title> is known, so titles can arrive late.
// onTitleChanged (where supported) lets us upgrade a hostname fallback to the
// real page title once it becomes available.
if (api.history.onTitleChanged) {
  api.history.onTitleChanged.addListener(async (changed) => {
    try {
      if (!isTrackable(changed.url) || !changed.title) return;
      const stored = await api.storage.local.get("recentSites");
      const recentSites = Array.isArray(stored.recentSites) ? stored.recentSites : [];
      let updated = false;
      for (const s of recentSites) {
        if (s.url === changed.url && s.title !== changed.title) {
          s.title = changed.title;
          updated = true;
        }
      }
      if (updated) await api.storage.local.set({ recentSites });
    } catch (e) {
      console.error("onTitleChanged update failed:", e);
    }
  });
}
