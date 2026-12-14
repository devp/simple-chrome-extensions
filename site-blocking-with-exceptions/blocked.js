// Must be an external script: MV3's extension-page CSP drops inline <script>.
const $ = (id) => document.getElementById(id);

const raw = new URLSearchParams(location.search).get("url") || "";
$("blocked-url").textContent = raw;

let decoded = raw;
try {
  decoded = decodeURIComponent(raw);
} catch {
  // malformed escape sequence — leave decoded === raw, skip the row
}
if (decoded !== raw) {
  $("decoded-label").hidden = false;
  $("blocked-url-decoded").textContent = decoded;
  $("blocked-url-decoded").hidden = false;
}

let hostname = "";
try {
  const u = new URL(raw);
  if (u.protocol === "http:" || u.protocol === "https:") hostname = u.hostname;
} catch {}

// hostname and each parent domain with >= 2 labels, minus hard-blocked ones
const candidates = [];
if (hostname) {
  const labels = hostname.split(".");
  for (let i = 0; i <= labels.length - 2; i++) {
    const d = labels.slice(i).join(".");
    if (!hostnameIsHardBlocked(d)) candidates.push(d);
  }
}

// Best-effort registrable domain: last 2 labels, or 3 for ccTLD second levels
// like co.uk. Misses only err narrower (e.g. www.abc.io -> www.abc.io).
function baseDomain(host) {
  if (/^[\d.]+$/.test(host) || host.startsWith("[")) return host; // IP
  const labels = host.split(".");
  const n = labels.length >= 3 && labels.at(-1).length === 2 && labels.at(-2).length <= 3 ? 3 : 2;
  return labels.slice(-n).join(".");
}

// Temp unblock covers the widest non-hard-blocked candidate within baseDomain.
const tempDomain =
  candidates.filter((c) => c.endsWith(baseDomain(hostname))).at(-1) || hostname;

if (hostname && hostnameIsHardBlocked(hostname)) {
  $("reason").textContent = "This site is permanently blocked.";
} else if (hostname) {
  setUpAllowForm();
  $("temp-domain").textContent = tempDomain;
  setUpTempForm(async (minutes) => {
    await addTempAllow(tempDomain, minutes);
    location.replace(raw);
  });
}

function setUpAllowForm() {
  if (!candidates.length) return;

  $("allow-candidates").textContent = candidates.join(" or ");
  const input = $("allow-input");
  const err = $("allow-error");

  typedOnly(
    input,
    (inputType) => {
      err.textContent = inputType === "insertText" ? "Typo — start over." : "Typing only — start over.";
    },
    (next) => candidates.some((c) => c.startsWith(next))
  );
  input.addEventListener("input", () => (err.textContent = ""));

  $("allow-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const domain = input.value;
    if (!candidates.includes(domain)) {
      err.textContent = "Not finished.";
      return;
    }
    const domains = await getAllowedDomains();
    if (!domains.includes(domain)) {
      domains.push(domain);
      await setAllowedDomains(domains);
    }
    location.replace(raw);
  });
  $("allow-form").hidden = false;
}
