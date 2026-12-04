const $ = (id) => document.getElementById(id);

async function send(msg) {
  const r = await chrome.runtime.sendMessage(msg);
  if (!r?.ok) $("error").textContent = r?.error ?? "no response";
  return r;
}

function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

async function draw() {
  const { stack = [], archive = [] } = await chrome.storage.local.get(["stack", "archive"]);
  $("empty").hidden = stack.length > 0;
  $("stack").replaceChildren(
    ...stack
      .slice()
      .reverse()
      .map((t, i) => {
        const li = el("li", { className: i === 0 ? "top" : "" }, el("span", { className: "name", textContent: t.name }));
        if (i === 0) {
          li.append(el("button", { textContent: "Done", onclick: () => send({ type: "pop" }).then(draw) }));
        } else {
          li.append(el("button", { textContent: "Resume", onclick: () => send({ type: "raise", taskId: t.id }).then(draw) }));
        }
        return li;
      }),
  );
  $("archive").replaceChildren(
    ...archive.slice(0, 5).map((a) =>
      el(
        "li",
        {},
        el("span", { className: "name", textContent: a.name, title: a.urls.join("\n") }),
        el("span", { className: "muted", textContent: `${a.urls.length} tabs` }),
      ),
    ),
  );
}

$("push").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("name").value.trim();
  if (!name) return;
  await send({ type: "push", name });
  window.close();
});

draw();
