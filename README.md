# Custom Highlighter

A Chrome extension that highlights words and phrases on any webpage using fully customizable, color-coded lists.

## Install

1. Clone or download this repository
2. Open `chrome://extensions` in Chrome
3. Enable **Developer mode** (top right)
4. Click **Load unpacked** and select the project folder
5. The extension icon will appear in your toolbar

No build step required.

## Features

- Multiple highlight lists, each with its own color and style
- Per-list enable/disable toggle
- List priority — lists higher in the order take precedence when words overlap
- Style options per list: background color, bold, italic, underline, transparent (invisible blocker)
- Wildcard and anchor support in word patterns
- Right-click any word on a page to instantly add or remove it from a list
- Per-site whitelist — control which sites the extension runs on
- Master on/off toggle
- Import / export all data as JSON

## Usage

### Popup

Click the extension icon to open the popup.

- **Toggle** (top) — globally enables or disables all highlighting
- **Add/Remove site** buttons — add or remove the current site from the whitelist using a `*.domain.com` wildcard pattern
- Each list row shows its color, name, and word count
- Click a row to open the edit page for that list
- Use the up/down arrows to reorder lists (order determines priority)
- Toggle the switch on a row to enable/disable that list without deleting it
- Click the trash icon to delete a list

### Editing a List

Opens as a full tab. Set the list name, pick a color, choose text styles, and enter one word or phrase per line.

- **Sort A–Z** — alphabetically sorts the word list
- **Filter** — type to narrow the displayed words (does not modify the list)
- **Transparent** — disables the background color; words appear unstyled but still block lower-priority matches from highlighting that region

### Right-click Menu

Right-click any word on a page to see a **Custom Highlighter** submenu. Each list gets one or two options:

- **Add "[word]" to [list]** — adds the full word under the cursor
- **Remove "[word]" from [list]** — removes it if already present
- If a portion of the word is highlighted by a different (lower-priority) entry, a second option appears to remove just that sub-match

The menu updates as you hover, so it reflects whatever word is under your cursor.

### Options Page

Click the settings icon in the popup (or go to `chrome://extensions` → Details → Extension options).

- Edit the whitelist as plain text, one pattern per line
- `*` matches all sites
- `*.example.com` matches any subdomain of example.com
- **Export** — saves all lists and settings as a timestamped JSON backup
- **Import** — restores from a backup file (replaces all current data)

## Word Pattern Syntax

Each line in a word list is treated as a pattern:

| Pattern | Matches |
|---------|---------|
| `hello` | the exact word `hello` |
| `rock*` | `rock`, `rocks`, `rocking`, etc. |
| `*fish` | `goldfish`, `swordfish`, etc. |
| `^hello` | `hello` only at the start of a text block |
| `world$` | `world` only at the end of a text block |

Matching is case-insensitive. Longer patterns take priority over shorter ones within the same list.

## Privacy

- All data is stored locally in `chrome.storage.local`
- No network requests are made
- No analytics, no telemetry, no external dependencies
- The extension requires access to all sites solely to inject the highlighter

## License

MIT — see [LICENSE](LICENSE)
