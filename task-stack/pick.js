const $ = (id) => document.getElementById(id);
const url = new URLSearchParams(location.search).get("url");
let tasks = [];

$("url").textContent = url;

async function go(msg) {
  const tab = await chrome.tabs.getCurrent();
  const r = await chrome.runtime.sendMessage({ ...msg, tabId: tab.id, url });
  if (!r?.ok) $("error").textContent = r?.error ?? "no response";
}

// Pinned tabs are exempt from the gate (background.js). Pin before navigating so the gate sees it.
async function pin() {
  const tab = await chrome.tabs.getCurrent();
  await chrome.tabs.update(tab.id, { pinned: true });
  location.replace(url);
}
$("pin").onclick = pin;

function cancel() {
  if (history.length > 1) history.back();
  else chrome.tabs.getCurrent().then((t) => chrome.tabs.remove(t.id));
}

chrome.storage.local.get("stack").then(({ stack = [] }) => {
  tasks = stack.slice().reverse();
  $("tasks").replaceChildren(
    ...tasks.map((t, i) => {
      const b = document.createElement("button");
      b.append(Object.assign(document.createElement("kbd"), { textContent: i + 1 }), t.name);
      b.onclick = () => go({ type: "assign", taskId: t.id });
      const li = document.createElement("li");
      li.append(b);
      return li;
    }),
  );
});

$("push").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("name").value.trim();
  if (name) go({ type: "push", name });
});

// Typed-only (no paste/drop/edits) retype of a random code; any slip rerolls it.
function randomSlug(n = 8) {
  const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*-_=+?~";
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => CHARS[b % CHARS.length]).join("");
}

let slug;
function reroll(msg) {
  slug = randomSlug();
  $("bypass-slug").textContent = slug;
  $("bypass-input").value = "";
  $("error").textContent = msg;
}
reroll("");

$("bypass-input").addEventListener("beforeinput", (e) => {
  const input = e.target;
  const next = input.value + (e.data ?? "");
  const atEnd = input.selectionStart === input.value.length;
  if (e.inputType !== "insertText" || !atEnd || !slug.startsWith(next)) {
    e.preventDefault();
    reroll("Typo or non-typing input — new code.");
  }
});
$("bypass-input").addEventListener("drop", (e) => e.preventDefault());
$("bypass").addEventListener("submit", async (e) => {
  e.preventDefault();
  if ($("bypass-input").value !== slug) return reroll("Not finished — new code.");
  const r = await chrome.runtime.sendMessage({ type: "bypass" });
  if (!r?.ok) return ($("error").textContent = r?.error ?? "no response");
  location.replace(url);
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") return cancel();
  if ($("name").value || e.target.id === "bypass-input") return;
  if (e.key === "^") {
    e.preventDefault();
    return pin();
  }
  if (!/^[1-9]$/.test(e.key)) return;
  const t = tasks[Number(e.key) - 1];
  if (t) {
    e.preventDefault();
    go({ type: "assign", taskId: t.id });
  }
});
