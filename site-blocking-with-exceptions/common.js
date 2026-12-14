// Shared allow-list helpers used by background.js and options.js

const STORAGE_KEY = "allowedDomains";

async function getAllowedDomains() {
  const { [STORAGE_KEY]: domains } = await chrome.storage.sync.get(STORAGE_KEY);
  return Array.isArray(domains) ? domains : [];
}

async function setAllowedDomains(domains) {
  await chrome.storage.sync.set({ [STORAGE_KEY]: domains });
}

// hostname matches if it equals an allow-listed domain, or is a subdomain of one
// (e.g. allow-listing "example.com" also allows "www.example.com").
function hostnameIsAllowed(hostname, allowedDomains) {
  return allowedDomains.some(
    (domain) => hostname === domain || hostname.endsWith("." + domain)
  );
}

// Same exact/subdomain matching, applied against the hard-coded blocklist.
function hostnameIsBlocked(hostname, blockedDomains) {
  return blockedDomains.some(
    (domain) => hostname === domain || hostname.endsWith("." + domain)
  );
}

function hostnameIsHardBlocked(hostname) {
  return (
    hostnameIsBlocked(hostname, HARD_BLOCKLIST) &&
    !hostnameIsAllowed(hostname, HARD_BLOCKLIST_EXCEPTIONS)
  );
}

// Temporary unblocks: { domain: expiresAtMs } in storage.local (not synced).
const TEMP_KEY = "tempAllows";

async function getActiveTempAllows() {
  const { [TEMP_KEY]: all = {} } = await chrome.storage.local.get(TEMP_KEY);
  const now = Date.now();
  return Object.fromEntries(Object.entries(all).filter(([, exp]) => exp > now));
}

async function addTempAllow(domain, minutes) {
  const active = await getActiveTempAllows();
  active[domain] = Date.now() + minutes * 60_000;
  await chrome.storage.local.set({ [TEMP_KEY]: active });
}

// Global pause: every non-hard-blocked site allowed until this time (ms).
const PAUSE_KEY = "pausedUntil";

async function getPausedUntil() {
  const { [PAUSE_KEY]: until = 0 } = await chrome.storage.local.get(PAUSE_KEY);
  return until > Date.now() ? until : 0;
}

async function setPausedUntil(until) {
  await chrome.storage.local.set({ [PAUSE_KEY]: until });
}
