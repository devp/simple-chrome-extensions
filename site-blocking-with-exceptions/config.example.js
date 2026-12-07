// Tracked defaults. Local overrides go in config.js (gitignored), which is
// loaded after this file and should redefine all three vars:
//   cp config.example.js config.js
// `var` (not const) so config.js can redeclare them.

// Domains that can never be allowed, permanently or temporarily.
var HARD_BLOCKLIST = [
  "youtube.com",
  "facebook.com",
];

// Subdomains that override HARD_BLOCKLIST. Still subject to the normal allow
// list (not auto-allowed).
var HARD_BLOCKLIST_EXCEPTIONS = [
  "music.youtube.com",
  "accounts.youtube.com",
];

// Defines how much time if no password.
var TEMP_MINUTES_IF_NO_PASSWORD = 0;

// 8-char password -> minutes of temporary unblock. Empty skips password.
var TEMP_UNBLOCK_PASSWORDS = {};
