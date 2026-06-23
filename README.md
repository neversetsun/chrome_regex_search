# Regex Finder — Chrome Extension

Find regex patterns on any webpage with real-time highlighting and a side panel for navigating results.

## Features

- **Live search** — highlights update as you type (300ms debounce)
- **Hybrid UI** — quick popup for fast searches, side panel for deep exploration
- **All JS regex flags** — g, i, m, s, u with toggle checkboxes (g and i on by default)
- **Match navigation** — Enter / Shift+Enter or prev/next buttons. "Match N of M" counter
- **Pattern history** — last 20 patterns saved with deduplication (reused patterns move to top)
- **Restricted page fallback** — paste-text search mode for chrome:// and similar pages
- **Efficient DOM handling** — TreeWalker + splitText, no innerHTML manipulation
- **On-demand injection** — content script only injected when you search, not on every page

## Install (Development)

1. Clone this repo
2. Open Chrome → `chrome://extensions`
3. Enable "Developer mode" (toggle in top right)
4. Click "Load unpacked" → select the `src/` directory
5. Navigate to any webpage and click the extension icon

## Usage

### Quick Search (Popup)
1. Click the extension icon in the toolbar
2. Type a regex pattern (e.g., `\d{3}-\d{4}`)
3. Matches highlight on the page in yellow; the active match is orange
4. Press Enter for next match, Shift+Enter for previous
5. Toggle flags (g, i, m, s, u) as needed

### Deep Search (Side Panel)
1. Click "Open in Panel" in the popup, or open the side panel directly
2. Same search bar with collapsible flags
3. Scrollable results list shows each match with surrounding context (~40 chars)
4. Click any result to jump to it on the page
5. Use prev/next buttons or keyboard to navigate

### Restricted Pages
On chrome://, edge://, or Chrome Web Store pages where content scripts are blocked:
1. Copy the page text (Ctrl+A, Ctrl+C)
2. Paste into the text area in the popup
3. Regex search runs locally on the pasted text
4. Results shown in the popup (no page highlighting available)

## Project Structure

```
src/
├── manifest.json              # Extension manifest (MV3)
├── popup/                     # Quick search popup
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── sidepanel/                 # Side panel with results list
│   ├── sidepanel.html
│   ├── sidepanel.css
│   └── sidepanel.js
├── content/                   # Page highlighting script
│   ├── content.js             # TreeWalker + splitText, messaging
│   └── highlight.css          # Match highlight styles
├── background/
│   └── service-worker.js      # Minimal: side panel setup only
└── lib/                       # Shared utilities
    ├── regex-engine.js        # Pure regex matching with context extract
    ├── storage.js             # chrome.storage.local wrapper (history)
    ├── messages.js            # Message type constants
    └── debounce.js            # Debounce utility with cancel()
```

## Development

```bash
# Run all unit tests
node --test tests/*.test.js

# Load extension in Chrome
# 1. chrome://extensions → Developer mode
# 2. Load unpacked → select src/
# 3. Open any page, click extension icon
```

## Tech Stack

- **Manifest V3** — Chrome Extension standard
- **Plain HTML/CSS/JS** — no framework, keeps bundle small
- **ES Modules** — native import/export
- **chrome.sidePanel API** — Chrome 114+
- **chrome.storage.local** — pattern history persistence
- **chrome.storage.session** — popup → side panel state handoff
- **Node test runner** — built-in `node:test` for unit testing
