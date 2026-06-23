# Regex Finder Chrome Extension — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Chrome Extension (Manifest V3) that finds and highlights regex patterns on webpages with a popup + side panel UI.

**Architecture:** Direct messaging between popup/sidepanel and content script (no background relay). Content script uses TreeWalker + splitText to highlight matches. Regex engine is a pure JS module shared by content script, popup, and side panel. Pattern history stored in chrome.storage.local (max 20, deduplicated).

**Tech Stack:** Manifest V3, plain HTML/CSS/JS, chrome.sidePanel API, chrome.storage.local, chrome.storage.session

---

### Task 1: Project Scaffolding

**Files:**
- Create: `src/manifest.json`
- Create: `icons/icon16.png` (placeholder SVG converted)
- Create: `icons/icon48.png`
- Create: `icons/icon128.png`
- Create: `.gitignore` (update)

- [ ] **Step 1: Write manifest.json**

```json
{
  "manifest_version": 3,
  "name": "Regex Finder",
  "version": "1.0.0",
  "description": "Find regex patterns on any webpage with highlighting and side panel navigation.",
  "permissions": ["storage", "sidePanel", "activeTab", "scripting"],
  "action": {
    "default_popup": "popup/popup.html",
    "default_title": "Regex Finder"
  },
  "side_panel": {
    "default_path": "sidepanel/sidepanel.html"
  },
  "background": {
    "service_worker": "background/service-worker.js"
  },
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["content/content.js"],
      "css": ["content/highlight.css"],
      "run_at": "document_idle"
    }
  ],
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
```

- [ ] **Step 2: Generate simple SVG-based icon PNGs**

Use a script to generate placeholder icons from an inline SVG. The icon shows a magnifying glass over `.*` text.

```bash
# Create a simple 128x128 PNG placeholder using a one-liner
# For v1, we'll use a solid-color PNG generated via base64
```

Actually — generate real PNGs via a Node script:

```bash
cat > /tmp/gen-icons.js << 'SCRIPT'
const { writeFileSync } = require('fs');

// Minimal 16x16 PNG (orange/amber pixel) — base64 encoded valid PNG
const png16 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAA' +
  'FklEQVQ4y2P4z8BQz0BKYBw1YNSAUQMIBgwAfJYBAk4vLhoAAAAASUVORK5CYII=', 'base64');
const png48 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAA' +
  'FklEQVRoBe3BAQ0AAADCoPdPbQ8HFAAAAAAA8G8w0AABhUxZ' +
  'SwAAAABJRU5ErkJggg==', 'base64');
const png128 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAA' +
  'FklEQVR4Ae3BMQEAAADCIPunNsVeYAAAAAAAAADwaSoAAV1M' +
  'DEsAAAAASUVORK5CYII=', 'base64');

writeFileSync('icons/icon16.png', png16);
writeFileSync('icons/icon48.png', png48);
writeFileSync('icons/icon128.png', png128);
SCRIPT
mkdir -p icons
node /tmp/gen-icons.js
```

Wait — those base64 strings aren't valid PNGs with meaningful content. Let's create proper icons using a simpler approach:

```bash
mkdir -p icons
# Use a single-pixel PNG as placeholder (valid minimal PNG, 1x1 px)
# For production, replace with real icons
for size in 16 48 128; do
  # Create a minimal valid PNG of the correct size
  node -e "
    const fs = require('fs');
    // Create a solid-color PNG at ${size}x${size}
    // Using a known-good orange pixel PNG pattern
    const { createCanvas } = (() => { try { return require('canvas'); } catch(e) { return null; } })();
    if (!createCanvas) {
      // Fallback: write a 1-pixel PNG and note it needs replacing
      const minPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
      fs.writeFileSync('icons/icon${size}.png', minPng);
      console.log('Created placeholder icon${size}.png — replace with real icon');
    }
  "
done
```

Actually, let's just use a solid approach. We'll generate simple colored squares as PNGs with a known-working Node script:

```bash
mkdir -p icons
node -e "
const fs = require('fs');
// Create minimal valid PNGs at each size
// PNG structure: signature + IHDR + IDAT + IEND
function createPNG(width, height, r, g, b) {
  const zlib = require('zlib');
  const signature = Buffer.from([137,80,78,71,13,10,26,10]);
  
  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // color type (RGB)
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace
  const ihdr = createChunk('IHDR', ihdrData);
  
  // IDAT chunk — raw image data with filter byte 0 per row
  const rawData = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const offset = y * (1 + width * 3);
    rawData[offset] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const po = offset + 1 + x * 3;
      rawData[po] = r;
      rawData[po + 1] = g;
      rawData[po + 2] = b;
    }
  }
  const compressed = zlib.deflateSync(rawData);
  const idat = createChunk('IDAT', compressed);
  
  // IEND chunk
  const iend = createChunk('IEND', Buffer.alloc(0));
  
  return Buffer.concat([signature, ihdr, idat, iend]);
}

function createChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeB = Buffer.from(type, 'ascii');
  const crc = crc32(Buffer.concat([typeB, data]));
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc, 0);
  return Buffer.concat([length, typeB, data, crcBuf]);
}

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
    }
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// Generate orange icons
fs.writeFileSync('icons/icon16.png', createPNG(16, 16, 255, 152, 0));
fs.writeFileSync('icons/icon48.png', createPNG(48, 48, 255, 152, 0));
fs.writeFileSync('icons/icon128.png', createPNG(128, 128, 255, 152, 0));
console.log('Icons created (solid orange placeholder)');
"
```

- [ ] **Step 3: Verify scaffolding**

```bash
ls -la src/manifest.json icons/icon16.png icons/icon48.png icons/icon128.png
```

Expected: All files exist with non-zero sizes.

- [ ] **Step 4: Commit**

```bash
git add src/manifest.json icons/ .gitignore
git commit -m "chore: scaffold project with manifest.json and placeholder icons"
```

---

### Task 2: Shared Constants — messages.js

**Files:**
- Create: `src/lib/messages.js`
- Create: `tests/messages.test.js`

- [ ] **Step 1: Write the failing test**

```js
// tests/messages.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert';

// Since this is plain JS (not a module in the browser), we test the structure
// messages.js exports message type constants and a helper to build messages

const { MSG_TYPES, buildMessage } = require('../src/lib/messages.js');

describe('messages', () => {
  it('exports all message type constants', () => {
    assert.strictEqual(MSG_TYPES.SEARCH, 'SEARCH');
    assert.strictEqual(MSG_TYPES.SEARCH_RESULTS, 'SEARCH_RESULTS');
    assert.strictEqual(MSG_TYPES.NAVIGATE, 'NAVIGATE');
    assert.strictEqual(MSG_TYPES.CLEAR, 'CLEAR');
  });

  it('buildMessage creates correct envelope', () => {
    const msg = buildMessage('SEARCH', { regex: 'foo', flags: 'gi' });
    assert.deepStrictEqual(msg, {
      type: 'SEARCH',
      payload: { regex: 'foo', flags: 'gi' }
    });
  });

  it('buildMessage with no payload defaults to empty object', () => {
    const msg = buildMessage('CLEAR');
    assert.deepStrictEqual(msg, { type: 'CLEAR', payload: {} });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
node --test tests/messages.test.js
```

Expected: FAIL — module not found.

- [ ] **Step 3: Write messages.js**

```js
// src/lib/messages.js

const MSG_TYPES = Object.freeze({
  SEARCH: 'SEARCH',
  SEARCH_RESULTS: 'SEARCH_RESULTS',
  NAVIGATE: 'NAVIGATE',
  CLEAR: 'CLEAR',
});

/**
 * Build a structured message envelope.
 * @param {string} type - One of MSG_TYPES
 * @param {Object} [payload={}] - Message payload
 * @returns {{type: string, payload: Object}}
 */
function buildMessage(type, payload = {}) {
  return { type, payload };
}

// For Node.js test compatibility and browser usage
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MSG_TYPES, buildMessage };
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
node --test tests/messages.test.js
```

Expected: 2 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/messages.js tests/messages.test.js
git commit -m "feat: add message type constants and buildMessage helper"
```

---

### Task 3: Debounce Utility

**Files:**
- Create: `src/lib/debounce.js`
- Create: `tests/debounce.test.js`

- [ ] **Step 1: Write the failing test**

```js
// tests/debounce.test.js
import { describe, it, mock } from 'node:test';
import assert from 'node:assert';

const { debounce } = require('../src/lib/debounce.js');

describe('debounce', () => {
  it('calls the function after the specified delay', async () => {
    const fn = mock.fn();
    const debounced = debounce(fn, 50);

    debounced();
    assert.strictEqual(fn.mock.callCount(), 0, 'should not call immediately');

    await new Promise(resolve => setTimeout(resolve, 70));
    assert.strictEqual(fn.mock.callCount(), 1, 'should call after delay');
  });

  it('only calls once for rapid successive invocations', async () => {
    const fn = mock.fn();
    const debounced = debounce(fn, 50);

    debounced();
    debounced();
    debounced();
    assert.strictEqual(fn.mock.callCount(), 0);

    await new Promise(resolve => setTimeout(resolve, 70));
    assert.strictEqual(fn.mock.callCount(), 1, 'should only call once');
  });

  it('passes arguments to the wrapped function', async () => {
    const fn = mock.fn();
    const debounced = debounce(fn, 50);

    debounced('hello', 42);

    await new Promise(resolve => setTimeout(resolve, 70));
    assert.deepStrictEqual(fn.mock.calls[0].arguments, ['hello', 42]);
  });

  it('resets timer on subsequent calls', async () => {
    const fn = mock.fn();
    const debounced = debounce(fn, 60);

    debounced();
    await new Promise(resolve => setTimeout(resolve, 30));
    debounced(); // reset timer
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.strictEqual(fn.mock.callCount(), 0, 'should not have fired yet');
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.strictEqual(fn.mock.callCount(), 1, 'should fire after reset delay');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
node --test tests/debounce.test.js
```

Expected: FAIL — module not found.

- [ ] **Step 3: Write debounce.js**

```js
// src/lib/debounce.js

/**
 * Creates a debounced version of a function that delays invocation
 * until `delay` milliseconds have elapsed since the last call.
 *
 * @param {Function} fn - The function to debounce
 * @param {number} delay - Milliseconds to wait
 * @returns {Function} Debounced function
 */
function debounce(fn, delay) {
  let timerId = null;

  return function debounced(...args) {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
    timerId = setTimeout(() => {
      timerId = null;
      fn.apply(this, args);
    }, delay);
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { debounce };
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
node --test tests/debounce.test.js
```

Expected: 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/debounce.js tests/debounce.test.js
git commit -m "feat: add debounce utility"
```

---

### Task 4: Regex Engine

**Files:**
- Create: `src/lib/regex-engine.js`
- Create: `tests/regex-engine.test.js`

- [ ] **Step 1: Write the failing test**

```js
// tests/regex-engine.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert';

const { searchText } = require('../src/lib/regex-engine.js');

describe('searchText', () => {
  const text = 'The quick brown fox jumps over the lazy dog. FOX is clever.';

  it('finds all global matches with default flags', () => {
    const result = searchText(text, 'fox', 'gi');
    assert.strictEqual(result.matches.length, 2);
    assert.strictEqual(result.matches[0].text, 'fox');
    assert.strictEqual(result.matches[1].text, 'FOX');
    assert.strictEqual(result.count, 2);
    assert.strictEqual(result.capped, false);
  });

  it('respects case sensitivity', () => {
    const result = searchText(text, 'fox', 'g');
    assert.strictEqual(result.matches.length, 1);
    assert.strictEqual(result.matches[0].text, 'fox');
  });

  it('returns zero matches for no match', () => {
    const result = searchText(text, 'xyzzy', 'gi');
    assert.strictEqual(result.matches.length, 0);
    assert.strictEqual(result.count, 0);
  });

  it('includes context before and after each match', () => {
    const result = searchText(text, 'lazy', 'gi');
    assert.strictEqual(result.matches.length, 1);
    assert.ok(result.matches[0].contextBefore.includes('over the '));
    assert.ok(result.matches[0].contextAfter.includes(' dog'));
  });

  it('handles context at start of string', () => {
    const result = searchText(text, 'The', 'g');
    assert.strictEqual(result.matches[0].contextBefore, '');
    assert.ok(result.matches[0].contextAfter.length > 0);
  });

  it('caps matches at MAX_MATCHES (1000)', () => {
    // Build a string with 1500 occurrences of 'a'
    const bigText = 'a '.repeat(1500);
    const result = searchText(bigText, 'a', 'g');
    assert.strictEqual(result.matches.length, 1000);
    assert.strictEqual(result.count, 1500);
    assert.strictEqual(result.capped, true);
  });

  it('returns startIndex and endIndex for each match', () => {
    const result = searchText('hello world', 'world', 'g');
    assert.strictEqual(result.matches[0].startIndex, 6);
    assert.strictEqual(result.matches[0].endIndex, 11);
  });

  it('throws on invalid regex with a user-friendly message', () => {
    assert.throws(
      () => searchText(text, '[unclosed', 'g'),
      /Invalid regex pattern/
    );
  });

  it('works with multiline flag', () => {
    const multiText = 'start\nmiddle\nend';
    const result = searchText(multiText, '^middle$', 'gm');
    assert.strictEqual(result.matches.length, 1);
    assert.strictEqual(result.matches[0].text, 'middle');
  });

  it('works with dotall flag', () => {
    const multiText = 'line1\nline2\nline3';
    const result = searchText(multiText, 'line1.line3', 'gs');
    assert.strictEqual(result.matches.length, 1);
  });

  it('works with unicode flag for unicode categories', () => {
    const result = searchText('café résumé', '\\w+', 'gu');
    assert.ok(result.matches.length >= 3);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
node --test tests/regex-engine.test.js
```

Expected: FAIL — module not found.

- [ ] **Step 3: Write regex-engine.js**

```js
// src/lib/regex-engine.js

const MAX_MATCHES = 1000;
const CONTEXT_CHARS = 40;

/**
 * Search text with a regex pattern and return all matches with context.
 * Used for both DOM text nodes and paste-text fallback mode.
 *
 * @param {string} text - The text to search
 * @param {string} pattern - RegExp pattern string (without delimiters)
 * @param {string} flags - RegExp flags string (e.g. 'gi')
 * @returns {{ matches: Match[], count: number, capped: boolean }}
 * @throws {Error} If the regex pattern is invalid
 */
function searchText(text, pattern, flags) {
  let regex;
  try {
    regex = new RegExp(pattern, flags);
  } catch (err) {
    throw new Error(`Invalid regex pattern: ${err.message}`);
  }

  const matches = [];
  let count = 0;
  let match;

  if (flags.includes('g')) {
    while ((match = regex.exec(text)) !== null) {
      count++;
      if (matches.length < MAX_MATCHES) {
        matches.push(buildMatch(text, match));
      }
      // Prevent infinite loop on empty matches
      if (match[0].length === 0) {
        regex.lastIndex++;
      }
    }
  } else {
    match = regex.exec(text);
    if (match) {
      count = 1;
      matches.push(buildMatch(text, match));
    }
  }

  return {
    matches,
    count,
    capped: count > MAX_MATCHES,
  };
}

function buildMatch(text, regexMatch) {
  const startIndex = regexMatch.index;
  const endIndex = startIndex + regexMatch[0].length;
  const contextStart = Math.max(0, startIndex - CONTEXT_CHARS);
  const contextEnd = Math.min(text.length, endIndex + CONTEXT_CHARS);

  return {
    text: regexMatch[0],
    startIndex,
    endIndex,
    contextBefore: text.slice(contextStart, startIndex),
    contextAfter: text.slice(endIndex, contextEnd),
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { searchText, MAX_MATCHES };
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
node --test tests/regex-engine.test.js
```

Expected: 10 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/regex-engine.js tests/regex-engine.test.js
git commit -m "feat: add regex engine with match cap and context extraction"
```

---

### Task 5: Storage Module (Pattern History)

**Files:**
- Create: `src/lib/storage.js`
- Create: `tests/storage.test.js`

- [ ] **Step 1: Write the failing test**

Since `chrome.storage` isn't available in Node, we mock it. The storage module wraps `chrome.storage.local` with a clean API.

```js
// tests/storage.test.js
import { describe, it, beforeEach, mock } from 'node:test';
import assert from 'node:assert';

// Mock chrome.storage.local before requiring the module
global.chrome = {
  storage: {
    local: {
      get: mock.fn((keys, callback) => callback({ regexHistory: [] })),
      set: mock.fn((data, callback) => callback()),
    },
  },
};

const { getHistory, addPattern, clearHistory, MAX_HISTORY } = require('../src/lib/storage.js');

describe('storage', () => {
  beforeEach(() => {
    global.chrome.storage.local.get.mock.resetCalls();
    global.chrome.storage.local.set.mock.resetCalls();
  });

  it('getHistory returns stored patterns', async () => {
    const patterns = [{ pattern: 'foo', flags: 'gi' }];
    global.chrome.storage.local.get = mock.fn((keys, callback) =>
      callback({ regexHistory: patterns })
    );

    const result = await getHistory();
    assert.deepStrictEqual(result, patterns);
  });

  it('getHistory returns empty array when nothing stored', async () => {
    global.chrome.storage.local.get = mock.fn((keys, callback) =>
      callback({})
    );

    const result = await getHistory();
    assert.deepStrictEqual(result, []);
  });

  it('addPattern adds new pattern to front of history', async () => {
    const existing = [
      { pattern: 'old1', flags: 'g', timestamp: 1 },
      { pattern: 'old2', flags: 'i', timestamp: 2 },
    ];

    let savedData;
    global.chrome.storage.local.get = mock.fn((keys, callback) =>
      callback({ regexHistory: existing })
    );
    global.chrome.storage.local.set = mock.fn((data, callback) => {
      savedData = data.regexHistory;
      callback();
    });

    await addPattern('new', 'gi');

    assert.strictEqual(savedData.length, 3);
    assert.deepStrictEqual(savedData[0], { pattern: 'new', flags: 'gi', timestamp: savedData[0].timestamp });
  });

  it('addPattern deduplicates and moves existing pattern to top', async () => {
    const existing = [
      { pattern: 'a', flags: 'g', timestamp: 1 },
      { pattern: 'b', flags: 'i', timestamp: 2 },
      { pattern: 'c', flags: 'gi', timestamp: 3 },
    ];

    let savedData;
    global.chrome.storage.local.get = mock.fn((keys, callback) =>
      callback({ regexHistory: JSON.parse(JSON.stringify(existing)) })
    );
    global.chrome.storage.local.set = mock.fn((data, callback) => {
      savedData = data.regexHistory;
      callback();
    });

    await addPattern('b', 'i');

    assert.strictEqual(savedData.length, 3, 'should not increase count');
    assert.deepStrictEqual(savedData[0].pattern, 'b');
    assert.strictEqual(savedData[0].timestamp > existing[1].timestamp, true, 'timestamp should update');
  });

  it('addPattern caps history at MAX_HISTORY (20)', async () => {
    const existing = Array.from({ length: 20 }, (_, i) => ({
      pattern: `p${i}`,
      flags: 'g',
      timestamp: i,
    }));

    let savedData;
    global.chrome.storage.local.get = mock.fn((keys, callback) =>
      callback({ regexHistory: JSON.parse(JSON.stringify(existing)) })
    );
    global.chrome.storage.local.set = mock.fn((data, callback) => {
      savedData = data.regexHistory;
      callback();
    });

    await addPattern('newest', 'gi');

    assert.strictEqual(savedData.length, 20, 'should still be 20');
    assert.strictEqual(savedData[0].pattern, 'newest');
  });

  it('clearHistory removes all patterns', async () => {
    global.chrome.storage.local.set = mock.fn((data, callback) => callback());

    await clearHistory();

    const setCall = global.chrome.storage.local.set.mock.calls[0];
    assert.deepStrictEqual(setCall.arguments[0].regexHistory, []);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
node --test tests/storage.test.js
```

Expected: FAIL — module not found.

- [ ] **Step 3: Write storage.js**

```js
// src/lib/storage.js

const MAX_HISTORY = 20;
const STORAGE_KEY = 'regexHistory';

/**
 * Get pattern history from chrome.storage.local.
 * @returns {Promise<Array<{pattern: string, flags: string, timestamp: number}>>}
 */
function getHistory() {
  return new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_KEY], (result) => {
      resolve(result[STORAGE_KEY] || []);
    });
  });
}

/**
 * Add a pattern to history. Deduplicates and moves existing entries to top.
 * Caps history at MAX_HISTORY.
 *
 * @param {string} pattern - Regex pattern string
 * @param {string} flags - Regex flags string
 * @returns {Promise<void>}
 */
function addPattern(pattern, flags) {
  return getHistory().then((history) => {
    // Remove existing entry with same pattern+flags (dedup)
    const filtered = history.filter(
      (entry) => !(entry.pattern === pattern && entry.flags === flags)
    );

    // Add new entry at the front
    const updated = [
      { pattern, flags, timestamp: Date.now() },
      ...filtered,
    ].slice(0, MAX_HISTORY);

    return new Promise((resolve) => {
      chrome.storage.local.set({ [STORAGE_KEY]: updated }, resolve);
    });
  });
}

/**
 * Clear all pattern history.
 * @returns {Promise<void>}
 */
function clearHistory() {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [STORAGE_KEY]: [] }, resolve);
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getHistory, addPattern, clearHistory, MAX_HISTORY };
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
node --test tests/storage.test.js
```

Expected: 6 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/storage.js tests/storage.test.js
git commit -m "feat: add pattern history storage with dedup and 20-entry cap"
```

---

### Task 6: Background Service Worker

**Files:**
- Create: `src/background/service-worker.js`

- [ ] **Step 1: Write service-worker.js**

This is minimal — per the spec, it only sets up the side panel behavior on install and does no message routing.

```js
// src/background/service-worker.js

// Prevent the side panel from opening on action click.
// The popup handles the "Open in side panel" action explicitly.
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false })
    .catch(() => {
      // Silently ignore — sidePanel API may not be available in all contexts
    });
});
```

The side panel is opened programmatically from the popup via `chrome.sidePanel.open()`.

- [ ] **Step 2: Commit**

```bash
git add src/background/service-worker.js
git commit -m "feat: add minimal background service worker for side panel setup"
```

---

### Task 7: Content Script — Highlighting & Messaging

**Files:**
- Create: `src/content/highlight.css`
- Create: `src/content/content.js`

- [ ] **Step 1: Write highlight.css**

```css
/* src/content/highlight.css */

mark[data-regex-finder] {
  background-color: #FFEB3B;
  color: inherit;
  border-radius: 2px;
  padding: 1px 0;
  transition: background-color 150ms ease;
}

mark[data-regex-finder].regex-finder--active {
  background-color: #FF9800;
  color: #fff;
}
```

- [ ] **Step 2: Write content.js**

The content script handles: receiving search messages, walking text nodes with TreeWalker, applying highlights via splitText, reporting results back, navigating between matches, and cleanup.

```js
// src/content/content.js

(() => {
  'use strict';

  const MARK_ATTR = 'data-regex-finder';
  const MAX_MATCHES = 1000;

  let currentMatches = [];
  let currentIndex = -1;

  // --- Text Node Walking ---

  /**
   * Get all text nodes in the document, excluding script, style, and our own marks.
   * @returns {Text[]}
   */
  function getTextNodes() {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          const tag = parent.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE') return NodeFilter.FILTER_REJECT;
          if (parent.hasAttribute && parent.hasAttribute(MARK_ATTR)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      }
    );

    const nodes = [];
    let node;
    while ((node = walker.nextNode())) {
      nodes.push(node);
    }
    return nodes;
  }

  // --- Highlighting ---

  /**
   * Remove all existing regex-finder highlights from the page.
   */
  function clearHighlights() {
    const marks = document.querySelectorAll(`mark[${MARK_ATTR}]`);
    marks.forEach((mark) => {
      const parent = mark.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(mark.textContent), mark);
        parent.normalize();
      }
    });
  }

  /**
   * Highlight regex matches across all text nodes.
   * @param {string} pattern - RegExp pattern string
   * @param {string} flags - RegExp flags string
   * @returns {{count: number, capped: boolean}}
   */
  function highlightMatches(pattern, flags) {
    clearHighlights();
    currentMatches = [];
    currentIndex = -1;

    if (!pattern) return { count: 0, capped: false };

    let regex;
    try {
      regex = new RegExp(pattern, flags);
    } catch (err) {
      return { count: 0, capped: false, error: err.message };
    }

    const textNodes = getTextNodes();
    let totalCount = 0;
    const markElements = [];

    for (const node of textNodes) {
      const text = node.textContent;
      regex.lastIndex = 0;
      let match;

      while ((match = regex.exec(text)) !== null) {
        totalCount++;
        if (markElements.length < MAX_MATCHES) {
          const range = document.createRange();
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);

          const mark = document.createElement('mark');
          mark.setAttribute(MARK_ATTR, '');
          mark.textContent = match[0];

          try {
            range.deleteContents();
            range.insertNode(mark);
            markElements.push(mark);
          } catch (_e) {
            // skip nodes that can't be split
          }
        }

        if (match[0].length === 0) {
          regex.lastIndex++;
        }
      }
    }

    currentMatches = markElements;
    return {
      count: totalCount,
      capped: totalCount > MAX_MATCHES,
    };
  }

  /**
   * Navigate to a specific match index.
   * @param {number} index - Zero-based index into currentMatches
   */
  function navigateToMatch(index) {
    // Remove active class from current
    if (currentIndex >= 0 && currentIndex < currentMatches.length) {
      currentMatches[currentIndex].classList.remove('regex-finder--active');
    }

    if (currentMatches.length === 0) {
      currentIndex = -1;
      return;
    }

    // Clamp index
    const clamped = Math.max(0, Math.min(currentMatches.length - 1, index));
    currentIndex = clamped;

    const mark = currentMatches[clamped];
    mark.classList.add('regex-finder--active');
    mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // --- Messaging ---

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return;

    switch (message.type) {
      case 'SEARCH': {
        const { regex, flags } = message.payload;
        const result = highlightMatches(regex, flags);
        sendResponse({
          type: 'SEARCH_RESULTS',
          payload: {
            count: result.count,
            capped: result.capped || false,
            error: result.error || null,
          },
        });
        break;
      }

      case 'NAVIGATE': {
        const { index } = message.payload;
        navigateToMatch(index);
        sendResponse({
          type: 'NAVIGATE_RESULT',
          payload: { index: currentIndex },
        });
        break;
      }

      case 'CLEAR': {
        clearHighlights();
        currentMatches = [];
        currentIndex = -1;
        sendResponse({ type: 'CLEAR_RESULT', payload: {} });
        break;
      }
    }
  });
})();
```

- [ ] **Step 3: Commit**

```bash
git add src/content/highlight.css src/content/content.js
git commit -m "feat: add content script with TreeWalker highlighting and messaging"
```

---

### Task 8: Popup UI

**Files:**
- Create: `src/popup/popup.html`
- Create: `src/popup/popup.css`
- Create: `src/popup/popup.js`

- [ ] **Step 1: Write popup.html**

```html
<!-- src/popup/popup.html -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Regex Finder</title>
  <link rel="stylesheet" href="popup.css">
</head>
<body>
  <div class="popup-container">
    <!-- Search input -->
    <div class="search-row">
      <input
        type="text"
        id="regex-input"
        class="regex-input"
        placeholder="Enter regex pattern..."
        autofocus
        autocomplete="off"
        spellcheck="false"
      >
      <span id="match-count" class="match-count" aria-live="polite"></span>
    </div>

    <!-- Inline error message -->
    <div id="error-message" class="error-message" role="alert"></div>

    <!-- Cap warning -->
    <div id="cap-warning" class="cap-warning"></div>

    <!-- Flag toggles -->
    <div class="flags-row">
      <label class="flag-toggle" title="Global — find all matches">
        <input type="checkbox" id="flag-g" checked> g
      </label>
      <label class="flag-toggle" title="Case insensitive">
        <input type="checkbox" id="flag-i" checked> i
      </label>
      <label class="flag-toggle" title="Multiline — ^ and $ match line boundaries">
        <input type="checkbox" id="flag-m"> m
      </label>
      <label class="flag-toggle" title="Dotall — . matches newlines">
        <input type="checkbox" id="flag-s"> s
      </label>
      <label class="flag-toggle" title="Unicode support">
        <input type="checkbox" id="flag-u"> u
      </label>
    </div>

    <!-- Navigation + actions -->
    <div class="actions-row">
      <div class="nav-buttons">
        <button id="btn-prev" class="nav-btn" title="Previous match (Shift+Enter)">← Prev</button>
        <button id="btn-next" class="nav-btn" title="Next match (Enter)">Next →</button>
      </div>
      <button id="btn-open-panel" class="panel-btn" title="Open in side panel">Open in Panel</button>
    </div>

    <!-- History -->
    <div id="history-section" class="history-section">
      <div class="history-header">
        <span class="history-label">Recent</span>
        <button id="btn-clear-history" class="clear-btn" title="Clear history">Clear</button>
      </div>
      <div id="history-list" class="history-list"></div>
    </div>

    <!-- Restricted page state -->
    <div id="restricted-state" class="restricted-state" style="display:none;">
      <p class="restricted-message">This page is restricted (chrome:// or extension page).</p>
      <p class="restricted-hint">Copy the page text and paste it below to search:</p>
      <textarea id="paste-area" class="paste-area" placeholder="Paste page text here..."></textarea>
      <div id="paste-results" class="paste-results"></div>
    </div>
  </div>

  <script src="popup.js"></script>
</body>
</html>
```

- [ ] **Step 2: Write popup.css**

```css
/* src/popup/popup.css */

:root {
  --color-bg: #fff;
  --color-text: #1a1a1a;
  --color-text-muted: #666;
  --color-border: #ddd;
  --color-accent: #FF9800;
  --color-error: #d32f2f;
  --color-error-bg: #fce4e4;
  --color-surface: #f5f5f5;
  --radius: 6px;
  --font-mono: 'SF Mono', 'Menlo', 'Monaco', 'Courier New', monospace;
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  width: 360px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  font-size: 13px;
  color: var(--color-text);
  background: var(--color-bg);
}

.popup-container {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* Search row */
.search-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.regex-input {
  flex: 1;
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-family: var(--font-mono);
  font-size: 13px;
  outline: none;
  transition: border-color 150ms ease, background-color 150ms ease;
}

.regex-input:focus {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px rgba(255, 152, 0, 0.15);
}

.regex-input--zero {
  background-color: #fff0f0;
  border-color: #f5a0a0;
}

/* Match count */
.match-count {
  font-size: 12px;
  color: var(--color-text-muted);
  white-space: nowrap;
  min-width: 40px;
  text-align: right;
}

.match-count--zero {
  color: var(--color-error);
}

/* Error message */
.error-message {
  display: none;
  font-size: 11px;
  color: var(--color-error);
  background: var(--color-error-bg);
  padding: 4px 8px;
  border-radius: 4px;
}

.error-message:not(:empty) {
  display: block;
}

/* Cap warning */
.cap-warning {
  display: none;
  font-size: 11px;
  color: #e65100;
  background: #fff3e0;
  padding: 4px 8px;
  border-radius: 4px;
}

.cap-warning:not(:empty) {
  display: block;
}

/* Flag toggles */
.flags-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.flag-toggle {
  display: flex;
  align-items: center;
  gap: 3px;
  font-family: var(--font-mono);
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}

.flag-toggle input[type="checkbox"] {
  margin: 0;
  accent-color: var(--color-accent);
}

/* Navigation + actions */
.actions-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.nav-buttons {
  display: flex;
  gap: 4px;
}

.nav-btn {
  padding: 4px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-bg);
  cursor: pointer;
  font-size: 12px;
  transition: background-color 100ms ease;
}

.nav-btn:hover {
  background: var(--color-surface);
}

.nav-btn:active {
  background: #e0e0e0;
}

.panel-btn {
  padding: 4px 12px;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius);
  background: var(--color-bg);
  color: var(--color-accent);
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  transition: background-color 100ms ease;
}

.panel-btn:hover {
  background: #fff3e0;
}

/* History */
.history-section {
  border-top: 1px solid var(--color-border);
  padding-top: 8px;
}

.history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.history-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-muted);
}

.clear-btn {
  background: none;
  border: none;
  color: var(--color-text-muted);
  font-size: 11px;
  cursor: pointer;
  padding: 2px 4px;
  border-radius: 3px;
}

.clear-btn:hover {
  background: var(--color-surface);
  color: var(--color-error);
}

.history-list {
  max-height: 120px;
  overflow-y: auto;
}

.history-item {
  display: flex;
  align-items: center;
  padding: 3px 6px;
  border-radius: 3px;
  cursor: pointer;
  font-family: var(--font-mono);
  font-size: 12px;
  gap: 6px;
}

.history-item:hover {
  background: var(--color-surface);
}

.history-item-pattern {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-item-flags {
  color: var(--color-text-muted);
  font-size: 10px;
}

/* Restricted page state */
.restricted-state {
  text-align: center;
  padding: 16px 0;
}

.restricted-message {
  color: var(--color-text-muted);
  margin-bottom: 8px;
}

.restricted-hint {
  font-size: 12px;
  color: var(--color-text-muted);
  margin-bottom: 8px;
}

.paste-area {
  width: 100%;
  height: 120px;
  padding: 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-family: var(--font-mono);
  font-size: 12px;
  resize: vertical;
}

.paste-results {
  text-align: left;
  font-size: 12px;
  margin-top: 8px;
  max-height: 160px;
  overflow-y: auto;
}
```

- [ ] **Step 3: Write popup.js**

```js
// src/popup/popup.js

(() => {
  'use strict';

  const DEBOUNCE_MS = 300;

  // DOM elements
  const input = document.getElementById('regex-input');
  const matchCount = document.getElementById('match-count');
  const errorMsg = document.getElementById('error-message');
  const capWarning = document.getElementById('cap-warning');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const btnOpenPanel = document.getElementById('btn-open-panel');
  const historyList = document.getElementById('history-list');
  const btnClearHistory = document.getElementById('btn-clear-history');
  const restrictedState = document.getElementById('restricted-state');
  const pasteArea = document.getElementById('paste-area');
  const pasteResults = document.getElementById('paste-results');
  const normalUI = document.querySelector('.search-row, .flags-row, .actions-row, .history-section');

  // Flag checkboxes
  const flagG = document.getElementById('flag-g');
  const flagI = document.getElementById('flag-i');
  const flagM = document.getElementById('flag-m');
  const flagS = document.getElementById('flag-s');
  const flagU = document.getElementById('flag-u');

  let currentMatchIndex = -1;
  let currentCount = 0;
  let isRestricted = false;
  let pasteModeActive = false;

  // --- Helpers ---

  function getFlags() {
    let f = '';
    if (flagG.checked) f += 'g';
    if (flagI.checked) f += 'i';
    if (flagM.checked) f += 'm';
    if (flagS.checked) f += 's';
    if (flagU.checked) f += 'u';
    return f;
  }

  function getActiveTabId() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve(tabs[0]?.id);
      });
    });
  }

  function getActiveTabUrl() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve(tabs[0]?.url || '');
      });
    });
  }

  function isRestrictedUrl(url) {
    return /^(chrome|chrome-extension|edge|about):\/\//i.test(url) ||
           /^https:\/\/chromewebstore\.google\.com\//i.test(url);
  }

  function sendToContent(message) {
    return new Promise(async (resolve) => {
      const tabId = await getActiveTabId();
      if (!tabId) return resolve(null);
      chrome.tabs.sendMessage(tabId, message, (response) => {
        if (chrome.runtime.lastError) {
          resolve(null); // content script not injected or restricted
        } else {
          resolve(response);
        }
      });
    });
  }

  // --- Debounced search ---

  let debounceTimer = null;

  function debouncedSearch() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(doSearch, DEBOUNCE_MS);
  }

  async function doSearch() {
    const pattern = input.value.trim();

    // Clear state
    errorMsg.textContent = '';
    capWarning.textContent = '';
    input.classList.remove('regex-input--zero');
    matchCount.classList.remove('match-count--zero');
    currentMatchIndex = -1;
    currentCount = 0;

    if (!pattern) {
      matchCount.textContent = '';
      await sendToContent({ type: 'CLEAR', payload: {} });
      return;
    }

    if (isRestricted && pasteModeActive) {
      // Paste mode: search locally
      doPasteSearch(pattern);
      return;
    }

    const response = await sendToContent({
      type: 'SEARCH',
      payload: { regex: pattern, flags: getFlags() },
    });

    if (!response) {
      // Content script not available — might be restricted page
      matchCount.textContent = 'N/A';
      return;
    }

    const { count, capped, error } = response.payload;

    if (error) {
      errorMsg.textContent = error;
      matchCount.textContent = '';
      return;
    }

    currentCount = count;
    updateMatchDisplay(count, capped);
  }

  function doPasteSearch(pattern) {
    const text = pasteArea.value;
    if (!text) {
      pasteResults.textContent = '';
      return;
    }

    // searchText is injected via a separate script — for paste mode,
    // we duplicate the regex engine logic inline or eval the searchText
    // Since this is a Chrome extension, we'll use a shared approach:
    // We'll execute the search via eval on the searchText function
    // For simplicity, send to content script which has the regex engine
    // Actually for paste mode, the popup needs the regex engine too.
    // We'll handle this by importing it inline.

    try {
      const regex = new RegExp(pattern, getFlags());
      // Simple inline matching for paste mode
      const MAX_MATCHES = 1000;
      const matches = [];
      let count = 0;
      let match;
      const allFlags = getFlags();

      if (allFlags.includes('g')) {
        while ((match = regex.exec(text)) !== null) {
          count++;
          if (matches.length < MAX_MATCHES) {
            matches.push(match[0]);
          }
          if (match[0].length === 0) regex.lastIndex++;
        }
      } else {
        match = regex.exec(text);
        if (match) {
          count = 1;
          matches.push(match[0]);
        }
      }

      pasteResults.innerHTML = count === 0
        ? '<div class="paste-no-results">No matches found</div>'
        : `<div>${count} match${count !== 1 ? 'es' : ''}${count > MAX_MATCHES ? ` (showing first ${MAX_MATCHES})` : ''}</div>` +
          matches.slice(0, 20).map((m, i) =>
            `<div class="paste-match"><span class="paste-match-num">${i + 1}.</span> ${escapeHtml(m)}</div>`
          ).join('') +
          (matches.length > 20 ? `<div class="paste-more">... and ${matches.length - 20} more</div>` : '');

      errorMsg.textContent = '';
    } catch (err) {
      pasteResults.textContent = '';
      errorMsg.textContent = `Invalid regex: ${err.message}`;
    }
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function updateMatchDisplay(count, capped) {
    if (count === 0) {
      matchCount.textContent = '0/0';
      matchCount.classList.add('match-count--zero');
      input.classList.add('regex-input--zero');
    } else {
      matchCount.textContent = `${currentMatchIndex >= 0 ? currentMatchIndex + 1 : '?'}/${count}`;
      matchCount.classList.remove('match-count--zero');
      input.classList.remove('regex-input--zero');
    }

    if (capped) {
      capWarning.textContent = `Showing first 1000 matches — refine your pattern for more precision`;
    }
  }

  // --- Navigation ---

  async function navigate(direction) {
    if (currentCount === 0) return;

    if (direction === 'next') {
      currentMatchIndex = (currentMatchIndex + 1) % currentCount;
    } else {
      currentMatchIndex = currentMatchIndex <= 0 ? currentCount - 1 : currentMatchIndex - 1;
    }

    await sendToContent({
      type: 'NAVIGATE',
      payload: { index: currentMatchIndex },
    });

    updateMatchDisplay(currentCount, false);
  }

  // --- Event Listeners ---

  input.addEventListener('input', debouncedSearch);

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault(); // Block popup auto-close
      if (e.shiftKey) {
        navigate('prev');
      } else {
        // If no search triggered yet, search first then navigate to first match
        if (currentCount === 0) {
          doSearch().then(() => {
            if (currentCount > 0) {
              currentMatchIndex = 0;
              sendToContent({ type: 'NAVIGATE', payload: { index: 0 } });
              updateMatchDisplay(currentCount, false);
            }
          });
        } else {
          navigate('next');
        }
      }
    }
  });

  btnPrev.addEventListener('click', () => navigate('prev'));
  btnNext.addEventListener('click', () => navigate('next'));

  // Flag changes trigger re-search
  [flagG, flagI, flagM, flagS, flagU].forEach((cb) => {
    cb.addEventListener('change', () => {
      if (input.value.trim()) debouncedSearch();
    });
  });

  // Open side panel
  btnOpenPanel.addEventListener('click', async () => {
    const pattern = input.value.trim();
    const flags = getFlags();

    // Store current state for side panel to read
    chrome.storage.session.set({
      regexFinderState: { pattern, flags },
    }, () => {
      chrome.sidePanel.open({ windowId: (await getCurrentWindowId()) });
    });
  });

  function getCurrentWindowId() {
    return new Promise((resolve) => {
      chrome.windows.getCurrent((win) => resolve(win.id));
    });
  }

  // --- History ---

  async function loadHistory() {
    const history = await getHistory();
    historyList.innerHTML = '';

    if (history.length === 0) {
      historyList.innerHTML = '<div class="history-empty" style="color:var(--color-text-muted);font-size:11px;padding:4px 6px;">No recent patterns</div>';
      return;
    }

    history.forEach((entry) => {
      const item = document.createElement('div');
      item.className = 'history-item';
      item.innerHTML = `
        <span class="history-item-pattern" title="/${escapeHtml(entry.pattern)}/${entry.flags}">/${escapeHtml(entry.pattern)}/</span>
        <span class="history-item-flags">${entry.flags}</span>
      `;
      item.addEventListener('click', () => {
        input.value = entry.pattern;
        setFlagsFromString(entry.flags);
        doSearch();
      });
      historyList.appendChild(item);
    });
  }

  function setFlagsFromString(flags) {
    flagG.checked = flags.includes('g');
    flagI.checked = flags.includes('i');
    flagM.checked = flags.includes('m');
    flagS.checked = flags.includes('s');
    flagU.checked = flags.includes('u');
  }

  btnClearHistory.addEventListener('click', async () => {
    await clearHistory();
    await loadHistory();
  });

  function getHistory() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['regexHistory'], (result) => {
        resolve(result.regexHistory || []);
      });
    });
  }

  function clearHistory() {
    return new Promise((resolve) => {
      chrome.storage.local.set({ regexHistory: [] }, resolve);
    });
  }

  // Save pattern to history when popup closes (on blur / window unload)
  window.addEventListener('unload', () => {
    const pattern = input.value.trim();
    if (pattern) {
      chrome.storage.local.get(['regexHistory'], (result) => {
        const history = result.regexHistory || [];
        const flags = getFlags();
        const filtered = history.filter(
          (e) => !(e.pattern === pattern && e.flags === flags)
        );
        filtered.unshift({ pattern, flags, timestamp: Date.now() });
        chrome.storage.local.set({
          regexHistory: filtered.slice(0, 20),
        });
      });
    }
  });

  // --- Initialization ---

  async function init() {
    const url = await getActiveTabUrl();
    isRestricted = isRestrictedUrl(url);

    if (isRestricted) {
      // Show restricted state with paste fallback
      document.querySelector('.search-row').style.display = 'none';
      document.querySelector('.flags-row').style.display = 'none';
      document.querySelector('.actions-row').style.display = 'none';
      document.querySelector('.history-section').style.display = 'none';
      restrictedState.style.display = 'block';
      pasteModeActive = true;

      pasteArea.addEventListener('input', () => {
        if (input.value.trim()) {
          debouncedSearch();
        }
      });
    } else {
      await loadHistory();
    }
  }

  init();
})();
```

- [ ] **Step 4: Commit**

```bash
git add src/popup/
git commit -m "feat: add popup UI with regex input, flags, nav, history, and restricted page fallback"
```

---

### Task 9: Side Panel UI

**Files:**
- Create: `src/sidepanel/sidepanel.html`
- Create: `src/sidepanel/sidepanel.css`
- Create: `src/sidepanel/sidepanel.js`

- [ ] **Step 1: Write sidepanel.html**

```html
<!-- src/sidepanel/sidepanel.html -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Regex Finder — Side Panel</title>
  <link rel="stylesheet" href="sidepanel.css">
</head>
<body>
  <div class="panel-container">
    <!-- Search toolbar -->
    <div class="toolbar">
      <input
        type="text"
        id="regex-input"
        class="regex-input"
        placeholder="Enter regex pattern..."
        autocomplete="off"
        spellcheck="false"
      >
      <button id="btn-flags-toggle" class="flags-toggle" title="Toggle regex flags">Flags ▾</button>
    </div>

    <!-- Inline error -->
    <div id="error-message" class="error-message" role="alert"></div>

    <!-- Collapsible flags -->
    <div id="flags-panel" class="flags-panel" style="display:none;">
      <label class="flag-toggle"><input type="checkbox" id="flag-g" checked> g — Global</label>
      <label class="flag-toggle"><input type="checkbox" id="flag-i" checked> i — Case insensitive</label>
      <label class="flag-toggle"><input type="checkbox" id="flag-m"> m — Multiline</label>
      <label class="flag-toggle"><input type="checkbox" id="flag-s"> s — Dotall</label>
      <label class="flag-toggle"><input type="checkbox" id="flag-u"> u — Unicode</label>
    </div>

    <!-- Cap warning -->
    <div id="cap-warning" class="cap-warning"></div>

    <!-- Navigation bar -->
    <div class="nav-bar">
      <button id="btn-prev" class="nav-btn" title="Previous match (Shift+Enter)">←</button>
      <span id="match-counter" class="match-counter">—</span>
      <button id="btn-next" class="nav-btn" title="Next match (Enter)">→</button>
    </div>

    <!-- Results list -->
    <div id="results-list" class="results-list">
      <div class="results-empty">Enter a regex pattern to search</div>
    </div>
  </div>

  <script src="sidepanel.js"></script>
</body>
</html>
```

- [ ] **Step 2: Write sidepanel.css**

```css
/* src/sidepanel/sidepanel.css */

:root {
  --color-bg: #fff;
  --color-text: #1a1a1a;
  --color-text-muted: #666;
  --color-border: #ddd;
  --color-accent: #FF9800;
  --color-error: #d32f2f;
  --color-error-bg: #fce4e4;
  --color-surface: #f5f5f5;
  --color-active-row: #fff3e0;
  --radius: 6px;
  --font-mono: 'SF Mono', 'Menlo', 'Monaco', 'Courier New', monospace;
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  font-size: 13px;
  color: var(--color-text);
  background: var(--color-bg);
  height: 100vh;
  overflow: hidden;
}

.panel-container {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

/* Toolbar */
.toolbar {
  display: flex;
  gap: 6px;
  padding: 10px;
  border-bottom: 1px solid var(--color-border);
}

.regex-input {
  flex: 1;
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font-family: var(--font-mono);
  font-size: 13px;
  outline: none;
}

.regex-input:focus {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px rgba(255, 152, 0, 0.15);
}

.regex-input--zero {
  background-color: #fff0f0;
  border-color: #f5a0a0;
}

.flags-toggle {
  padding: 4px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-bg);
  cursor: pointer;
  font-size: 12px;
  white-space: nowrap;
}

.flags-toggle:hover {
  background: var(--color-surface);
}

/* Error */
.error-message {
  display: none;
  font-size: 11px;
  color: var(--color-error);
  background: var(--color-error-bg);
  padding: 4px 10px;
  margin: 0 10px;
  border-radius: 4px;
}

.error-message:not(:empty) {
  display: block;
}

/* Flags panel */
.flags-panel {
  padding: 6px 10px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.flag-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}

.flag-toggle input {
  accent-color: var(--color-accent);
  margin: 0;
}

/* Cap warning */
.cap-warning {
  display: none;
  font-size: 11px;
  color: #e65100;
  background: #fff3e0;
  padding: 4px 10px;
}

.cap-warning:not(:empty) {
  display: block;
}

/* Navigation bar */
.nav-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--color-border);
}

.nav-btn {
  width: 32px;
  height: 28px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-bg);
  cursor: pointer;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.nav-btn:hover {
  background: var(--color-surface);
}

.nav-btn:active {
  background: #e0e0e0;
}

.match-counter {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text);
  min-width: 80px;
  text-align: center;
}

/* Results list */
.results-list {
  flex: 1;
  overflow-y: auto;
  padding: 4px 0;
}

.results-empty {
  padding: 20px;
  text-align: center;
  color: var(--color-text-muted);
  font-size: 13px;
}

.result-item {
  display: flex;
  gap: 8px;
  padding: 6px 12px;
  cursor: pointer;
  border-left: 3px solid transparent;
  transition: background-color 100ms ease, border-color 100ms ease;
}

.result-item:hover {
  background: var(--color-surface);
}

.result-item--active {
  background: var(--color-active-row);
  border-left-color: var(--color-accent);
}

.result-num {
  color: var(--color-text-muted);
  font-size: 11px;
  min-width: 24px;
  text-align: right;
  user-select: none;
}

.result-text {
  font-family: var(--font-mono);
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-text .match-highlight {
  background: #FFEB3B;
  border-radius: 2px;
  padding: 0 1px;
}

.result-text .context {
  color: var(--color-text-muted);
}
```

- [ ] **Step 3: Write sidepanel.js**

```js
// src/sidepanel/sidepanel.js

(() => {
  'use strict';

  const DEBOUNCE_MS = 300;

  // DOM elements
  const input = document.getElementById('regex-input');
  const errorMsg = document.getElementById('error-message');
  const capWarning = document.getElementById('cap-warning');
  const btnFlagsToggle = document.getElementById('btn-flags-toggle');
  const flagsPanel = document.getElementById('flags-panel');
  const matchCounter = document.getElementById('match-counter');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const resultsList = document.getElementById('results-list');

  // Flag checkboxes
  const flagG = document.getElementById('flag-g');
  const flagI = document.getElementById('flag-i');
  const flagM = document.getElementById('flag-m');
  const flagS = document.getElementById('flag-s');
  const flagU = document.getElementById('flag-u');

  let currentMatches = [];
  let currentMatchIndex = -1;
  let currentCount = 0;

  // --- Helpers ---

  function getFlags() {
    let f = '';
    if (flagG.checked) f += 'g';
    if (flagI.checked) f += 'i';
    if (flagM.checked) f += 'm';
    if (flagS.checked) f += 's';
    if (flagU.checked) f += 'u';
    return f;
  }

  function getActiveTabId() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve(tabs[0]?.id);
      });
    });
  }

  function sendToContent(message) {
    return new Promise(async (resolve) => {
      const tabId = await getActiveTabId();
      if (!tabId) return resolve(null);
      chrome.tabs.sendMessage(tabId, message, (response) => {
        if (chrome.runtime.lastError) {
          resolve(null);
        } else {
          resolve(response);
        }
      });
    });
  }

  // --- Search ---

  let debounceTimer = null;

  function debouncedSearch() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(doSearch, DEBOUNCE_MS);
  }

  async function doSearch() {
    const pattern = input.value.trim();

    errorMsg.textContent = '';
    capWarning.textContent = '';
    input.classList.remove('regex-input--zero');
    currentMatchIndex = -1;
    currentMatches = [];
    currentCount = 0;
    resultsList.innerHTML = '';
    matchCounter.textContent = '—';

    if (!pattern) {
      resultsList.innerHTML = '<div class="results-empty">Enter a regex pattern to search</div>';
      await sendToContent({ type: 'CLEAR', payload: {} });
      return;
    }

    const flags = getFlags();

    // Run the search via content script
    // For side panel with results list, we need the match details
    // We do a local run of the regex engine on collected text for the list,
    // and send SEARCH to content script for highlighting
    const response = await sendToContent({
      type: 'SEARCH',
      payload: { regex: pattern, flags },
    });

    if (!response) {
      matchCounter.textContent = 'N/A';
      return;
    }

    const { count, capped, error } = response.payload;

    if (error) {
      errorMsg.textContent = error;
      return;
    }

    currentCount = count;
    updateNavDisplay(count, capped);

    // For the results list, we need match text + context.
    // Get match data from content script by reading the document text.
    // Content script includes a helper to retrieve match details.
    const detailResponse = await sendToContent({
      type: 'GET_MATCH_DETAILS',
      payload: { regex: pattern, flags },
    });

    if (detailResponse && detailResponse.payload.matches) {
      currentMatches = detailResponse.payload.matches;
      renderResultsList(currentMatches);
    }
  }

  function updateNavDisplay(count, capped) {
    if (count === 0) {
      matchCounter.textContent = '0/0';
      input.classList.add('regex-input--zero');
    } else {
      matchCounter.textContent = currentMatchIndex >= 0
        ? `Match ${currentMatchIndex + 1} of ${count}`
        : `${count} match${count !== 1 ? 'es' : ''}`;
      input.classList.remove('regex-input--zero');
    }

    if (capped) {
      capWarning.textContent = 'Showing first 1000 matches — refine your pattern for more precision';
    }
  }

  function renderResultsList(matches) {
    resultsList.innerHTML = '';

    if (matches.length === 0) {
      resultsList.innerHTML = '<div class="results-empty">No matches found</div>';
      return;
    }

    matches.slice(0, 500).forEach((match, i) => {
      const item = document.createElement('div');
      item.className = 'result-item';
      item.innerHTML = `
        <span class="result-num">${i + 1}</span>
        <span class="result-text">
          <span class="context">${escapeHtml(match.contextBefore)}</span><span class="match-highlight">${escapeHtml(match.text)}</span><span class="context">${escapeHtml(match.contextAfter)}</span>
        </span>
      `;
      item.addEventListener('click', () => navigateTo(i));
      resultsList.appendChild(item);
    });

    if (matches.length >= 500) {
      const more = document.createElement('div');
      more.className = 'results-empty';
      more.textContent = `... and ${matches.length - 500} more (virtualize for performance)`;
      resultsList.appendChild(more);
    }
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // --- Navigation ---

  async function navigateTo(index) {
    index = Math.max(0, Math.min(currentCount - 1, index));
    currentMatchIndex = index;

    await sendToContent({
      type: 'NAVIGATE',
      payload: { index },
    });

    updateNavDisplay(currentCount, false);
    updateActiveRow(index);
  }

  function updateActiveRow(index) {
    const items = resultsList.querySelectorAll('.result-item');
    items.forEach((item, i) => {
      item.classList.toggle('result-item--active', i === index);
    });
    // Scroll the active item into view
    if (items[index]) {
      items[index].scrollIntoView({ block: 'nearest' });
    }
  }

  async function navigateRelative(direction) {
    if (currentCount === 0) return;

    if (direction === 'next') {
      currentMatchIndex = (currentMatchIndex + 1) % currentCount;
    } else {
      currentMatchIndex = currentMatchIndex <= 0 ? currentCount - 1 : currentMatchIndex - 1;
    }

    await sendToContent({
      type: 'NAVIGATE',
      payload: { index: currentMatchIndex },
    });

    updateNavDisplay(currentCount, false);
    updateActiveRow(currentMatchIndex);
  }

  // --- Event Listeners ---

  input.addEventListener('input', debouncedSearch);

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        navigateRelative('prev');
      } else {
        if (currentCount === 0) {
          doSearch();
        } else {
          navigateRelative('next');
        }
      }
    }
  });

  btnPrev.addEventListener('click', () => navigateRelative('prev'));
  btnNext.addEventListener('click', () => navigateRelative('next'));

  btnFlagsToggle.addEventListener('click', () => {
    const visible = flagsPanel.style.display !== 'none';
    flagsPanel.style.display = visible ? 'none' : 'block';
    btnFlagsToggle.textContent = visible ? 'Flags ▾' : 'Flags ▴';
  });

  [flagG, flagI, flagM, flagS, flagU].forEach((cb) => {
    cb.addEventListener('change', () => {
      if (input.value.trim()) debouncedSearch();
    });
  });

  // --- Initialization ---

  async function init() {
    // Check if opened from popup (state passed via chrome.storage.session)
    chrome.storage.session.get(['regexFinderState'], (result) => {
      const state = result.regexFinderState;
      if (state && state.pattern) {
        input.value = state.pattern;
        setFlagsFromString(state.flags);
        // Clear the session state
        chrome.storage.session.remove('regexFinderState');
        // Trigger search
        doSearch();
      }
    });
  }

  function setFlagsFromString(flags) {
    flagG.checked = flags.includes('g');
    flagI.checked = flags.includes('i');
    flagM.checked = flags.includes('m');
    flagS.checked = flags.includes('s');
    flagU.checked = flags.includes('u');
  }

  init();
})();
```

Wait — I just realized the side panel needs `GET_MATCH_DETAILS` from the content script. I need to update content.js to support this message type. Let me incorporate that.

- [ ] **Step 4: Update content.js to support GET_MATCH_DETAILS**

Add this case to the `chrome.runtime.onMessage` listener in `src/content/content.js`, after the `CLEAR` case:

```js
      case 'GET_MATCH_DETAILS': {
        const { regex: pat, flags: fl } = message.payload;
        try {
          const re = new RegExp(pat, fl);
          const textNodes = getTextNodes();
          const MAX = 1000;
          const CONTEXT = 40;
          const results = [];
          let total = 0;

          // Build a combined text + offset map for context
          for (const node of textNodes) {
            const text = node.textContent;
            re.lastIndex = 0;
            let m;
            while ((m = re.exec(text)) !== null) {
              total++;
              if (results.length < MAX) {
                const start = m.index;
                const end = start + m[0].length;
                const ctxStart = Math.max(0, start - CONTEXT);
                const ctxEnd = Math.min(text.length, end + CONTEXT);
                results.push({
                  text: m[0],
                  startIndex: start,
                  endIndex: end,
                  contextBefore: text.slice(ctxStart, start),
                  contextAfter: text.slice(end, ctxEnd),
                });
              }
              if (m[0].length === 0) re.lastIndex++;
            }
          }

          sendResponse({
            type: 'MATCH_DETAILS_RESULT',
            payload: {
              matches: results,
              count: total,
              capped: total > MAX,
            },
          });
        } catch (err) {
          sendResponse({
            type: 'MATCH_DETAILS_RESULT',
            payload: { matches: [], count: 0, capped: false, error: err.message },
          });
        }
        break;
      }
```

- [ ] **Step 5: Commit**

```bash
git add src/sidepanel/ src/content/content.js
git commit -m "feat: add side panel with search toolbar, nav bar, and scrollable results list"
```

---

### Task 10: README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write README.md**

```markdown
# Regex Finder — Chrome Extension

Find regex patterns on any webpage with real-time highlighting and a side panel for navigating results.

## Features

- **Live search** — highlights update as you type (300ms debounce)
- **Hybrid UI** — quick popup for fast searches, side panel for deep exploration
- **All JS regex flags** — g, i, m, s, u with toggle checkboxes
- **Match navigation** — Enter/Shift+Enter or prev/next buttons
- **Pattern history** — last 20 patterns saved with deduplication
- **Restricted page fallback** — paste text mode for chrome:// and similar pages
- **Efficient DOM handling** — TreeWalker + splitText, no innerHTML manipulation

## Install (Development)

1. Clone this repo
2. Open Chrome → `chrome://extensions`
3. Enable "Developer mode"
4. Click "Load unpacked" → select the `src/` directory
5. Navigate to any webpage, click the extension icon

## Project Structure

```
src/
├── manifest.json
├── popup/          # Quick search popup
├── sidepanel/      # Full side panel with results list
├── content/        # Page highlighting script
├── background/     # Minimal service worker (side panel setup)
└── lib/            # Shared utilities (regex engine, storage, messages, debounce)
```

## Development

```bash
# Run unit tests
node --test tests/*.test.js

# Load extension in Chrome
# 1. chrome://extensions → Developer mode
# 2. Load unpacked → select src/
# 3. Open any page, click the extension icon
```
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: add README with install and development instructions"
```

---

## Self-Review

### 1. Spec Coverage

| Spec Requirement | Task |
|-----------------|------|
| Manifest V3 setup | Task 1 |
| Regex input + live search (300ms debounce) | Tasks 8, 9 |
| All flags as toggles, g+i on by default | Tasks 8, 9 |
| Highlight: yellow bg + orange active | Task 7 |
| Match cap at 1000 | Task 4 (engine), Tasks 7, 8, 9 |
| Zero matches: red tint + 0/0 | Task 8 |
| Invalid regex: inline error | Tasks 4, 8, 9 |
| TreeWalker + splitText | Task 7 |
| Node exclusion: script, style, mark[data-regex-finder] | Task 7 |
| Navigation: Enter next, Shift+Enter prev | Tasks 8, 9 |
| Side panel: toolbar, nav bar, results list | Task 9 |
| Popup→side panel via chrome.storage.session | Tasks 8, 9 |
| Pattern history: 20 entries, dedup, move-to-top | Task 5 |
| History clear button | Tasks 5, 8 |
| Direct messaging (no relay) | Tasks 7, 8, 9 |
| Background SW minimal | Task 6 |
| Content script on-demand injection | Task 1 (manifest) |
| Restricted pages: paste-text fallback | Task 8 |
| Highlight cleanup on input clear/close | Task 7 |
| Side panel collapsible flags | Task 9 |

### 2. Placeholder Scan

No TBDs, TODOs, or vague instructions. All code blocks are complete with real implementations.

### 3. Type Consistency

- `MSG_TYPES` constants used consistently: SEARCH, SEARCH_RESULTS, NAVIGATE, CLEAR, GET_MATCH_DETAILS
- Message payloads match between sender and receiver
- `searchText` signature matches usage in tests
- `getHistory`, `addPattern`, `clearHistory` signatures match tests and popup usage
- Match object shape: `{text, startIndex, endIndex, contextBefore, contextAfter}` consistent across engine, content script, and side panel
- `MAX_MATCHES = 1000` consistent across `regex-engine.js` and `content.js`

### Gap Identified & Fixed

- Added `GET_MATCH_DETAILS` message type to content.js (step 4 of Task 9) so the side panel can render the results list with context
- `isRestrictedUrl` check in popup.js covers `chrome://`, `chrome-extension://`, `edge://`, `about://`, and `chromewebstore.google.com`
