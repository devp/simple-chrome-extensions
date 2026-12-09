// State: stack = [{id, name, groupId, created}], top = last. archive = newest first.
const COLORS = ["blue", "purple", "cyan", "green", "orange", "pink", "yellow", "red", "grey"];
const ARCHIVE_MAX = 200;
const BYPASS_MINUTES = 30;

// Serialize read-modify-write of storage across async listeners.
let lock = Promise.resolve();
function locked(fn) {
  const p = lock.then(fn, fn);
  lock = p.catch(() => {});
  return p;
}

async function load() {
  const { stack = [], archive = [] } = await chrome.storage.local.get(["stack", "archive"]);
  return { stack, archive };
}

async function save(state) {
  await chrome.storage.local.set(state);
  await render(state.stack);
}

async function bypassLeft() {
  const { bypassUntil = 0 } = await chrome.storage.local.get("bypassUntil");
  return Math.max(0, bypassUntil - Date.now());
}

async function render(stack) {
  const left = await bypassLeft();
  if (left) {
    const min = Math.ceil(left / 60_000);
    await chrome.action.setBadgeText({ text: `${min}m` });
    await chrome.action.setBadgeBackgroundColor({ color: "#d70" });
    await chrome.action.setTitle({ title: `Stack rules off: ${min} min left` });
    return;
  }
  const top = stack.at(-1);
  await chrome.action.setBadgeText({ text: top ? top.name.slice(0, 4) : "0" });
  await chrome.action.setBadgeBackgroundColor({ color: top ? "#3a6" : "#80868b" });
  await chrome.action.setTitle({
    title: top ? stack.map((t) => t.name).reverse().join("\n↑ ") : "No task — push one",
  });
}

// Expand the top task's group, collapse the rest.
async function focus(stack) {
  for (const [i, t] of stack.entries()) {
    try {
      await chrome.tabGroups.update(t.groupId, { collapsed: i !== stack.length - 1 });
    } catch {
      // group gone or holds the active tab (Chrome refuses to collapse it)
    }
  }
}

async function activateTaskTab(task) {
  const [tab] = await chrome.tabs.query({ groupId: task.groupId });
  if (tab) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  }
}

async function push(name, tabId) {
  const state = await load();
  if (tabId == null) tabId = (await chrome.tabs.create({ active: true })).id;
  const groupId = await chrome.tabs.group({ tabIds: [tabId] });
  await chrome.tabGroups.update(groupId, {
    title: name,
    color: COLORS[state.stack.length % COLORS.length],
    collapsed: false,
  });
  state.stack.push({ id: crypto.randomUUID(), name, groupId, created: Date.now() });
  await save(state);
  await focus(state.stack);
}

async function pop() {
  const state = await load();
  const task = state.stack.pop();
  if (!task) return;
  const tabs = await chrome.tabs.query({ groupId: task.groupId });
  state.archive.unshift({
    name: task.name,
    urls: tabs.map((t) => t.url),
    created: task.created,
    done: Date.now(),
  });
  state.archive.length = Math.min(state.archive.length, ARCHIVE_MAX);
  await save(state); // before removing tabs, so tabGroups.onRemoved finds nothing to drop

  const next = state.stack.at(-1);
  if (next) {
    await focus(state.stack);
    await activateTaskTab(next);
  } else if (tabs.length) {
    // Keep the window alive when its last tabs close.
    const winTabs = await chrome.tabs.query({ windowId: tabs[0].windowId });
    if (winTabs.every((t) => t.groupId === task.groupId)) {
      await chrome.tabs.create({ windowId: tabs[0].windowId });
    }
  }
  if (tabs.length) await chrome.tabs.remove(tabs.map((t) => t.id));
}

// Move a task to the top. Soft enforcement: switching tasks reorders the stack.
async function raise(taskId, { activate = true } = {}) {
  const state = await load();
  const i = state.stack.findIndex((t) => t.id === taskId);
  if (i === -1) return;
  const [task] = state.stack.splice(i, 1);
  state.stack.push(task);
  await save(state);
  if (activate) await activateTaskTab(task);
  await focus(state.stack);
}

async function assign(taskId, tabId) {
  const { stack } = await load();
  const task = stack.find((t) => t.id === taskId);
  if (!task) return;
  await chrome.tabs.group({ tabIds: [tabId], groupId: task.groupId });
  await raise(taskId, { activate: false });
}

async function bypass() {
  await chrome.storage.local.set({ bypassUntil: Date.now() + BYPASS_MINUTES * 60_000 });
  await chrome.alarms.create("bypass", { periodInMinutes: 1 });
  await render((await load()).stack);
}

chrome.alarms.onAlarm.addListener((a) =>
  locked(async () => {
    if (a.name !== "bypass") return;
    if (!(await bypassLeft())) {
      await chrome.alarms.clear("bypass");
      await chrome.storage.local.remove("bypassUntil");
    }
    await render((await load()).stack);
  }),
);

// --- Gate: every http(s) tab in a normal window belongs to a task group. ---

chrome.webNavigation.onBeforeNavigate.addListener(async (d) => {
  if (d.frameId !== 0 || !/^https?:/.test(d.url)) return;
  const tab = await chrome.tabs.get(d.tabId).catch(() => null); // prerender tabs have no Tab
  if (!tab || tab.groupId !== -1 || tab.pinned || tab.incognito) return;
  const win = await chrome.windows.get(tab.windowId);
  if (win.type !== "normal") return; // installed-app / popup windows are exempt
  if (await bypassLeft()) return;

  if (tab.openerTabId != null) {
    const opener = await chrome.tabs.get(tab.openerTabId).catch(() => null);
    if (opener && opener.groupId !== -1) {
      await chrome.tabs.group({ tabIds: [tab.id], groupId: opener.groupId });
      return;
    }
  }

  const pick = chrome.runtime.getURL("pick.html") + "?url=" + encodeURIComponent(d.url);
  await chrome.tabs.update(d.tabId, { url: pick });
});

// --- Keep stack in sync with what happens to tabs/groups directly. ---

chrome.tabs.onActivated.addListener(({ tabId }) =>
  locked(async () => {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || tab.groupId === -1) return;
    const { stack } = await load();
    const task = stack.find((t) => t.groupId === tab.groupId);
    if (task && task !== stack.at(-1)) await raise(task.id, { activate: false });
  }),
);

chrome.tabGroups.onRemoved.addListener((group) =>
  locked(async () => {
    const state = await load();
    const n = state.stack.length;
    state.stack = state.stack.filter((t) => t.groupId !== group.id);
    if (state.stack.length !== n) await save(state);
  }),
);

chrome.tabGroups.onUpdated.addListener((group) =>
  locked(async () => {
    const state = await load();
    const task = state.stack.find((t) => t.groupId === group.id);
    if (task && group.title && task.name !== group.title) {
      task.name = group.title;
      await save(state);
    }
  }),
);

// Group ids don't survive a browser restart; re-match by title.
async function reconcile() {
  const state = await load();
  const groups = await chrome.tabGroups.query({});
  const used = new Set();
  state.stack = state.stack.flatMap((t) => {
    const g =
      groups.find((g) => g.id === t.groupId && g.title === t.name && !used.has(g.id)) ||
      groups.find((g) => g.title === t.name && !used.has(g.id));
    if (!g) return [];
    used.add(g.id);
    return [{ ...t, groupId: g.id }];
  });
  await save(state);
  await focus(state.stack);
}

chrome.runtime.onStartup.addListener(() => locked(reconcile));
chrome.runtime.onInstalled.addListener(() => locked(reconcile));

// --- Messages from popup.html / pick.html ---

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  locked(async () => {
    switch (msg.type) {
      case "push":
        await push(msg.name, msg.tabId);
        break;
      case "pop":
        await pop();
        break;
      case "raise":
        await raise(msg.taskId);
        break;
      case "assign":
        await assign(msg.taskId, msg.tabId);
        break;
      case "bypass":
        await bypass();
        break;
    }
    if (msg.url && msg.tabId != null) await chrome.tabs.update(msg.tabId, { url: msg.url });
  }).then(
    () => reply({ ok: true }),
    (e) => reply({ ok: false, error: String(e) }),
  );
  return true;
});
