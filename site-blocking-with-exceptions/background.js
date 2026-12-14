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

  if (await getPausedUntil()) return;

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
