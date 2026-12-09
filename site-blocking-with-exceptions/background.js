importScripts("common.js", "config.example.js");
try {
  importScripts("config.js");
} catch {
  // no local config; example defaults apply
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.runtime.openOptionsPage();
});

chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  // Only gate top-level frame navigations; leave sub-frames alone.
  if (details.frameId !== 0) return;

  let url;
  try {
    url = new URL(details.url);
  } catch {
    return;
  }

  // Only gate http(s) navigations — leave chrome://, extension pages, etc. alone.
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  if (hostnameIsHardBlocked(url.hostname)) {
    redirectToBlocked(details.tabId, details.url);
    return;
  }

  const allowedDomains = await getAllowedDomains();
  if (hostnameIsAllowed(url.hostname, allowedDomains)) return;

  const tempAllows = await getActiveTempAllows();
  if (hostnameIsAllowed(url.hostname, Object.keys(tempAllows))) return;

  redirectToBlocked(details.tabId, details.url);
});

function redirectToBlocked(tabId, originalUrl) {
  const blockedUrl =
    chrome.runtime.getURL("blocked.html") + "?url=" + encodeURIComponent(originalUrl);
  chrome.tabs.update(tabId, { url: blockedUrl });
}

// Badge: time left on a temporary unblock for each tab's site.
chrome.action.setBadgeBackgroundColor({ color: "#f9ab00" });
chrome.action.setBadgeTextColor({ color: "#000" });
chrome.alarms.create("badge", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(refreshBadges);
chrome.storage.onChanged.addListener(refreshBadges);
chrome.tabs.onUpdated.addListener((_tabId, info) => {
  if (info.url) refreshBadges();
});
refreshBadges();

function formatRemaining(ms) {
  const m = Math.ceil(ms / 60_000);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

async function refreshBadges() {
  const [allowed, temp, tabs] = await Promise.all([
    getAllowedDomains(),
    getActiveTempAllows(),
    chrome.tabs.query({}),
  ]);
  const now = Date.now();
  for (const tab of tabs) {
    let host = "";
    try {
      host = new URL(tab.url).hostname;
    } catch {}
    let text = "";
    let title = "Site Allow List";
    if (host && !hostnameIsAllowed(host, allowed)) {
      const expiries = Object.entries(temp)
        .filter(([d]) => hostnameIsAllowed(host, [d]))
        .map(([, exp]) => exp);
      if (expiries.length) {
        const left = Math.max(...expiries) - now;
        text = formatRemaining(left);
        title = `${host}: temporarily unblocked, ${Math.ceil(left / 60_000)} min left`;
      }
    }
    // tab may have closed since the query
    chrome.action.setBadgeText({ tabId: tab.id, text }).catch(() => {});
    chrome.action.setTitle({ tabId: tab.id, title }).catch(() => {});
  }
}
