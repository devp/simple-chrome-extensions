// Password + retype-the-code form shared by blocked.html and options.html.
// Both pages use the same element ids.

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

function randomSlug(n = 8) {
  const SLUG_CHARS =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*-_=+?~";
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (b) => SLUG_CHARS[b % SLUG_CHARS.length]).join("");
}

// Calls onUnlock(minutes) on a correct password + code. Returns false (and
// leaves the form hidden) if config allows no temporary unblocks at all.
function setUpTempForm(onUnlock) {
  const $ = (id) => document.getElementById(id);
  let noPasswords = !Object.keys(TEMP_UNBLOCK_PASSWORDS).length;
  if (noPasswords && !TEMP_MINUTES_IF_NO_PASSWORD) return false;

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
    reroll("");
    await onUnlock(minutes);
  });
  $("temp-form").hidden = false;
  return true;
}
