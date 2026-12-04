# minimalist-chrome-site-blocking-extension

Simple site blocking extension for Chrome (v3 API). Small enough to read and understand yourself.

## Usage

Clone this repoistory, edit `./rules_1.json` to fit your usecase, and install this extension locally
in Chrome developer mode.

## Motivation

In some environments, you either may not have permissiont to install third-party extensions, or are
avoiding doing so for security reasons. This minimalist extension does just one simple thing.

## Caveats

- If cached page, you can still get the content. Clear cache, or modify code to use a custo
hook on `webNavigation.onCommitted listener` or similar.

## TODO

- Make it easier to write the blocklist as a text file, rather than editing JSON.
