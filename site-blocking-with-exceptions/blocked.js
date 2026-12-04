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

if (hostname && hostnameIsHardBlocked(hostname)) {
  $("reason").textContent = "This site is permanently blocked.";
} else if (hostname) {
  setUpAllowForm();
  setUpTempForm();
}

// Allow only keystroke-typed characters: paste, drop, autofill, and deletions
// all reset the field. `onInsert` sees the would-be value and may reject it.
function typedOnly(input, onReset, onInsert = () => true) {
  input.addEventListener("beforeinput", (e) => {
    const next = input.value + (e.data ?? "");
    const atEnd = input.selectionStart === input.value.length;
    if (e.inputType !== "insertText" || !atEnd || !onInsert(next)) {
      e.preventDefault();
      input.value = "";
      onReset(e.inputType);
    }
  });
  input.addEventListener("drop", (e) => e.preventDefault());
}

function setUpAllowForm() {
  // hostname and each parent domain with >= 2 labels, minus hard-blocked ones
  const labels = hostname.split(".");
  const candidates = [];
  for (let i = 0; i <= labels.length - 2; i++) {
    const d = labels.slice(i).join(".");
    if (!hostnameIsHardBlocked(d)) candidates.push(d);
  }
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

function randomSlug(n = 8) {
  const SLUG_CHARS =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*-_=+?~";
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (b) => SLUG_CHARS[b % SLUG_CHARS.length]).join("");
}

function setUpTempForm() {
  let noPasswords = !Object.keys(TEMP_UNBLOCK_PASSWORDS).length;
  if (noPasswords && !TEMP_MINUTES_IF_NO_PASSWORD) return;

  const pw = $("temp-password");
  const pw_label = $("temp-password-label");
  const pw_vis = noPasswords ? 'none' : '';
  pw.style.display = pw_vis;
  pw_label.style.display = pw_vis;

  const slugInput = $("temp-slug-input");
  const err = $("temp-error");
  let slug;

  const reroll = (msg) => {
    slug = randomSlug();
    $("temp-slug").textContent = slug;
    pw.value = "";
    slugInput.value = "";
    err.textContent = msg;
  };
  reroll("");

  const onReset = () => reroll("Typing only — new code.");
  typedOnly(pw, onReset);
  typedOnly(slugInput, onReset);

  $("temp-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const minutes = Object.hasOwn(TEMP_UNBLOCK_PASSWORDS, pw.value)
      ? TEMP_UNBLOCK_PASSWORDS[pw.value]
      : TEMP_MINUTES_IF_NO_PASSWORD;
    if (!minutes || slugInput.value !== slug) {
      reroll("Wrong — new code.");
      pw.focus();
      return;
    }
    await addTempAllow(hostname, minutes);
    location.replace(raw);
  });
  $("temp-form").hidden = false;
}
