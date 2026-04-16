# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Loading the Extension

No build step. Load unpacked in Chrome:
- `chrome://extensions` → Enable Developer mode → Load unpacked → select this folder
- After any JS/HTML/CSS change: click the reload icon on the extension card, then reload the target tab

## Architecture

Manifest V3 Chrome extension. No bundler, no dependencies — plain JS files loaded directly by Chrome.

### Files and responsibilities

- **`background.js`** — Service worker. Initializes `chrome.storage.local` on install, listens for storage changes and sends a `refresh` message to the active tab, handles the `getData` message from content scripts.
- **`content.js`** — Injected into every page. Does all DOM highlighting via `TreeWalker` over text nodes. Listens for `refresh` messages, debounces at 300ms, and watches for dynamic content via `MutationObserver`.
- **`popup/popup.js`** — Extension popup UI. Manages the list overview (enable/disable, reorder, delete), master on/off toggle, and whitelist add/remove buttons for the current tab's domain.
- **`edit/edit.js`** — Full-tab editor (opens as a new tab via `chrome.tabs.create`). Creates or edits a single list: name, words textarea, color, style checkboxes, filter/sort tools. Saves directly to storage then closes the tab.
- **`options/options.js`** — Options page. Raw textarea editor for the whitelist, plus export/import JSON backup.

### Storage schema (`chrome.storage.local`)

```
whitelist:        string[]   // Glob patterns; '*' = all sites, '*.domain.com' = wildcard subdomain
lists:            List[]     // Ordered array; first list wins on highlight overlap
extensionEnabled: boolean
```

```
List {
  id:              string    // Date.now().toString()
  name:            string
  color:           string    // Hex color
  transparent:     boolean   // Renders as invisible blocker (suppresses lower-priority matches)
  bold/italic/underline: boolean
  fontSizeIncrease: number   // Additive font size delta (0 = no change)
  enabled:         boolean
  words:           string[]  // One entry per line; supports * wildcards and ^ $ anchors
}
```

### Highlighting logic (`content.js`)

1. Checks `extensionEnabled` and `matchesWhitelist` before doing anything.
2. For each enabled list, sorts words longest-first before matching (so `teddy bear` beats `bear`).
3. Walks all text nodes; collects all regex matches across all lists.
4. Resolves overlaps: first match in array wins (list order = priority; within a list, longer word wins).
5. Builds a `DocumentFragment` to replace each text node in a single DOM operation.

`patternToRegex` handles `*` (non-whitespace wildcard), `^`/`$` anchors, and uses the `u` Unicode flag.

### Messaging flow

Storage change → `background.js` `storage.onChanged` → `chrome.tabs.sendMessage({ action: 'refresh' })` → `content.js` `debouncedHighlightPage()`

The edit page and options page write to storage directly; the popup listens to `storage.onChanged` to stay in sync without a separate message channel.

## Known issues / planned work

See `Next Prompts.txt` for the backlog. Key items:
- Filter-then-edit bug in the word list textarea (filter leaves stale `dataset.originalWords`)
- `fontSizeIncrease` field exists in the data schema but is not yet applied in `content.js`
- `*.` subdomain wildcard handling is done at save-time in the popup but not normalized on import
