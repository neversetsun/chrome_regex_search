# Regex Finder Chrome Extension — Design Spec

**Date:** 2026-06-21
**Status:** Approved (grilled and refined)

## Overview

A Chrome Extension (Manifest V3) that lets users find regex patterns in any webpage. Matches are highlighted on the page with navigation controls. A quick popup mode and a full side panel mode are both available.

## Interaction Model

**Hybrid: Popup + Side Panel**

1. Click extension icon → popup with regex input, flag toggles, match count, and "Open in side panel" button
2. Side panel opens for full results: scrollable match list with context, navigation bar (prev/next), and "Match N of M" counter
3. Typing searches live with 300ms debounce — matches highlight on the page and count updates in popup
4. **Keyboard:** `Enter` → next match (jumps to first match if on popup input; `preventDefault()` blocks popup auto-close). `Shift+Enter` → previous match. These work when focus is on the popup/sidepanel input or the page.

### Highlight Persistence

- Highlights remain on the page as long as **either** popup or side panel is open and has an active (non-empty) regex
- When the last UI surface with an active search closes, highlights are removed from the page
- When the input is cleared to empty, highlights clear immediately
- Clicking "Open in side panel" transfers state via `chrome.storage.session` so highlights persist across the transition

## Features

### Regex Search
- Input field accepting any valid JavaScript regex literal (no need for leading/trailing `/`)
- All JS regex flags as toggleable checkboxes:
  - `g` (global) — **on by default**
  - `i` (case insensitive) — **on by default**
  - `m` (multiline) — off by default
  - `s` (dotall) — off by default
  - `u` (unicode) — off by default
- Live search with 300ms debounce — no explicit "search" button needed
- **Match cap:** Stops after 1000 matches. UI shows "Showing first 1000 matches — refine your pattern for more precision" when the cap is hit
- **Zero matches state:** Input background turns light red, count shows "0/0" (matches Chrome's native find bar style)
- **Invalid regex:** Inline error message below the input in red text, showing the caught `SyntaxError.message`. Matches cleared.

### Text Node Matching
- Regex runs against individual text nodes only — no cross-node matching for v1
- Nodes excluded from traversal: `<script>`, `<style>`, and `<mark data-regex-finder>`

### Match Display
- **All matches:** high-contrast yellow background (`#FFEB3B`)
- **Current/active match:** orange background (`#FF9800`), scrolled into view with `scrollIntoView({block: 'center'})`
- Highlights applied via `TreeWalker` + `splitText()` approach — no `innerHTML` manipulation
- Cleanup: all `<mark>` elements removed when input is cleared or last UI surface closes

### Navigation
- Popup: shows match count only (e.g., "3/47" or "0/0")
- Side panel: "Match N of M" navigation bar with ← prev / next → buttons
- Keyboard: `Enter` → next match, `Shift+Enter` → previous match
- Clicking a result in the side panel list scrolls to that match on the page

### Side Panel Layout
- Compact top toolbar: regex input + collapsible "Flags ▾" section
- Below toolbar: navigation bar `← Match 3 of 47 →` on one line
- Remaining vertical space: scrollable, numbered results list
- Each result entry shows: match text + ~40 characters of surrounding context
- Current match highlighted in the list
- Self-sufficient: can search entirely from the side panel with popup closed

### Pattern History
- Last 20 patterns stored in `chrome.storage.local`
- Shown as a dropdown/list below the input in the popup
- **Deduplication:** reusing a pattern moves it to the top (no duplicate entries)
- Click a past pattern to re-run it with its saved flags
- "Clear history" button to wipe all saved patterns

### Restricted Pages
On `chrome://`, `chrome-extension://`, and `chrome.google.com/webstore` pages (where content script injection is blocked):
- Popup shows a disabled state with message: "This page is restricted"
- A text area fallback is provided: "Copy the page text and paste here to search"
- Regex engine runs on pasted text, results shown in a side-panel-only list (no page highlighting)

### Out of Scope (for v1)
- Replace functionality
- Cross-node regex matching
- Dynamic content tracking (MutationObserver)
- Regex over multiple tabs simultaneously
- Export/import of patterns
- Dark mode toggle
- Regex syntax validation hints (rely on JS error messages)
- i18n (English only)

## Architecture

### Component Diagram

```
┌──────────────┐     chrome.tabs.sendMessage    ┌──────────────┐
│   Popup      │───────────────────────────────▶│ Content      │
│  popup.html  │◀───────────────────────────────│ content.js   │
│  + JS + CSS  │     (direct, no relay)          │ + highlight  │
└──────┬───────┘                                 └──────────────┘
       │                                               ▲
       │ chrome.storage.session                        │
       │ (open-in-panel state)               chrome.tabs.sendMessage
       ▼                                               │
┌──────────────┐                              ┌──────────────┐
│  Side Panel  │─────────────────────────────▶│  Background  │
│ sidepanel/   │◀────────────────────────────  │  SW (minimal)│
│ + JS + CSS   │     (direct, no relay)        │  setup only  │
└──────────────┘                              └──────────────┘
       │
       │ chrome.storage.local
       ▼
┌──────────────────┐
│   History Store  │
│   (20 patterns)  │
└──────────────────┘
```

### Communication Model

**Direct messaging — no relay.** Both popup and side panel communicate directly with the content script via `chrome.tabs.sendMessage`. They resolve the active tab via `chrome.tabs.query({active: true, currentWindow: true})`.

**Background service worker** is minimal — only handles `chrome.runtime.onInstalled` to call `chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: false})`. No message routing, no cached state.

**chrome.storage.session** is used only for the "Open in side panel" transition: popup writes `{regex, flags}` before opening the panel; side panel reads it on load.

### Content Script Injection

**On-demand** via `chrome.scripting.executeScript` when the first search is triggered. Not injected on every page load. Uses `"activeTab"` + `"scripting"` permissions.

### Message Protocol

All messages use a `{type, payload}` envelope:

| Type | Direction | Payload |
|------|-----------|---------|
| `SEARCH` | Popup/SidePanel → Content | `{regex: string, flags: string}` |
| `SEARCH_RESULTS` | Content → Popup/SidePanel | `{count: number, matches: Match[], capped: boolean}` |
| `NAVIGATE` | Popup/SidePanel → Content | `{index: number}` |
| `CLEAR` | Popup/SidePanel → Content | `{}` |

History operations use `chrome.storage.local` directly (no message passing).

### Match Data Shape

```ts
interface Match {
  text: string;          // The matched text
  startIndex: number;    // Character offset in document
  endIndex: number;      // Character offset end
  contextBefore: string; // ~40 chars before match
  contextAfter: string;  // ~40 chars after match
}
```

## File Structure

```
chrome_regex_extension/
├── src/
│   ├── manifest.json
│   ├── popup/
│   │   ├── popup.html
│   │   ├── popup.js
│   │   └── popup.css
│   ├── sidepanel/
│   │   ├── sidepanel.html
│   │   ├── sidepanel.js
│   │   └── sidepanel.css
│   ├── content/
│   │   ├── content.js        # TreeWalker + splitText, highlighting, messaging
│   │   └── highlight.css     # Mark styles (injected with content script)
│   ├── background/
│   │   └── service-worker.js # Minimal: onInstalled → sidePanel setup only
│   └── lib/
│       ├── regex-engine.js   # Pure regex matching, match cap, paste-text mode
│       ├── storage.js        # chrome.storage.local wrapper (history CRUD)
│       ├── messages.js       # Message type constants + send wrappers
│       └── debounce.js       # Debounce utility
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── tests/
│   ├── regex-engine.test.js
│   ├── storage.test.js
│   └── integration.test.js
├── docs/
│   └── superpowers/
│       └── specs/
│           └── 2026-06-21-regex-finder-extension-design.md
└── README.md
```

## Tech Stack

- **Manifest V3** — required for new Chrome extensions
- **Plain HTML/CSS/JS** — no framework; keeps bundle small and avoids CSP issues
- **`chrome.sidePanel` API** — available since Chrome 114
- **`chrome.storage.local`** — for pattern history persistence
- **`chrome.storage.session`** — for popup → side panel state handoff
- **`chrome.tabs.sendMessage`** — direct messaging (no relay)
- **`chrome.scripting.executeScript`** — on-demand content script injection
- **CSS Custom Properties** — for theming and consistent styling

### Permissions Required (manifest.json)

- `"storage"` — pattern history (`chrome.storage.local`)
- `"sidePanel"` — side panel support
- `"activeTab"` — access current tab's DOM
- `"scripting"` — on-demand content script injection

## Testing Strategy

### Unit Tests
- `regex-engine.js`: pattern matching, flag combinations, edge cases (empty pattern, invalid regex), match cap (1000), paste-text mode
- `storage.js`: CRUD operations, history limit (20), deduplication on re-use
- `debounce.js`: timing behavior

### Integration Tests
- Direct messaging: popup → content script round-trip
- Side panel opening and result rendering
- History persistence across popup open/close
- Restricted pages: paste-text fallback mode

### Manual Testing Checklist
- [ ] Regex matches correctly highlighted on various page layouts
- [ ] Navigation (prev/next) scrolls to correct match
- [ ] Side panel results list stays in sync with page highlights
- [ ] Pattern history persists across browser sessions
- [ ] Clear history works
- [ ] Flag toggles produce correct behavior
- [ ] Invalid regex shows inline error below input
- [ ] Zero matches shows red input tint + "0/0"
- [ ] 1000+ match cap shows warning message
- [ ] Extension works on text-heavy pages (Wikipedia, docs)
- [ ] Extension works on SPAs (Gmail, Twitter — static content)
- [ ] Highlights do not break page layout or interactivity
- [ ] Highlight cleanup on popup close / input clear
- [ ] "Open in side panel" preserves search state
- [ ] Restricted pages show paste-text fallback
- [ ] History deduplication: re-used pattern moves to top

## Performance Constraints

- Debounce search to 300ms to avoid excessive DOM traversal
- Content script uses `TreeWalker` → `splitText()` over text nodes (no `innerHTML`)
- Match cap at 1000 to prevent excessive DOM modification
- Side panel list should virtualize if match count exceeds 500
- No layout thrashing — batch DOM reads and writes
- Bundle size target: < 50KB total
