/**
 * Popup script for Regex Finder extension.
 * Handles regex input, flag toggles, match navigation, history, and restricted page fallback.
 *
 * @module popup
 */
import { debounce } from '../lib/debounce.js';
import { buildMessage, MSG_TYPES } from '../lib/messages.js';
import { searchText, MAX_MATCHES } from '../lib/regex-engine.js';
import { getHistory, addPattern, clearHistory } from '../lib/storage.js';

// ── DOM References ──
const elements = {
  regexInput: document.getElementById('regex-input'),
  matchCount: document.getElementById('match-count'),
  errorMsg: document.getElementById('error-message'),
  capWarning: document.getElementById('cap-warning'),
  prevBtn: document.getElementById('prev-btn'),
  nextBtn: document.getElementById('next-btn'),
  positionLabel: document.getElementById('position-label'),
  panelBtn: document.getElementById('panel-btn'),
  historyList: document.getElementById('history-list'),
  clearHistoryBtn: document.getElementById('clear-history-btn'),
  normalState: document.getElementById('normal-state'),
  restrictedState: document.getElementById('restricted-state'),
  pasteArea: document.getElementById('paste-area'),
  restrictedInput: document.getElementById('restricted-input'),
  restrictedSearchBtn: document.getElementById('restricted-search-btn'),
  restrictedError: document.getElementById('restricted-error'),
  restrictedResults: document.getElementById('restricted-results'),
};

const flagInputs = {
  g: document.getElementById('flag-g'),
  i: document.getElementById('flag-i'),
  m: document.getElementById('flag-m'),
  s: document.getElementById('flag-s'),
  u: document.getElementById('flag-u'),
};

// ── State ──
let tabId = null;
let currentMatchIndex = -1;
let totalMatchCount = 0;
let isRestricted = false;
let hasInjected = false;
let pastedText = '';

// ── Flag helpers ──

function getFlags() {
  let flags = '';
  if (flagInputs.g.checked) flags += 'g';
  if (flagInputs.i.checked) flags += 'i';
  if (flagInputs.m.checked) flags += 'm';
  if (flagInputs.s.checked) flags += 's';
  if (flagInputs.u.checked) flags += 'u';
  return flags;
}

// ── UI Update Helpers ──

function updateMatchCount(count, capped, error) {
  const input = elements.regexInput;

  if (error) {
    elements.errorMsg.textContent = error;
    elements.matchCount.textContent = '0/0';
    elements.matchCount.classList.add('match-count--zero');
    input.classList.add('regex-input--zero');
    elements.capWarning.classList.remove('cap-warning--visible');
    return;
  }

  elements.errorMsg.textContent = '';

  if (count === 0 && input.value.trim()) {
    elements.matchCount.textContent = '0/0';
    elements.matchCount.classList.add('match-count--zero');
    input.classList.add('regex-input--zero');
  } else {
    elements.matchCount.textContent = count === 0 ? '0/0' : `?/${count}`;
    elements.matchCount.classList.remove('match-count--zero');
    input.classList.remove('regex-input--zero');
  }

  elements.capWarning.classList.toggle('cap-warning--visible', !!capped);

  totalMatchCount = count;
  updateNavButtons();
}

function updatePositionLabel(index, total) {
  if (total === 0) {
    elements.positionLabel.textContent = '0 / 0';
  } else {
    elements.positionLabel.textContent = `${index + 1} / ${total}`;
  }
}

function updateNavButtons() {
  const hasMatches = totalMatchCount > 0;
  elements.prevBtn.disabled = !hasMatches;
  elements.nextBtn.disabled = !hasMatches;
  updatePositionLabel(currentMatchIndex, totalMatchCount);
}

function setLoadingState() {
  elements.matchCount.textContent = '...';
  elements.matchCount.classList.remove('match-count--zero');
  elements.regexInput.classList.remove('regex-input--zero');
  elements.errorMsg.textContent = '';
}

// ── Content Script Communication ──

async function ensureContentScriptInjected(targetTabId) {
  if (hasInjected) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: targetTabId },
      files: ['content/content.js'],
    });
    await chrome.scripting.insertCSS({
      target: { tabId: targetTabId },
      files: ['content/highlight.css'],
    });
    hasInjected = true;
  } catch (e) {
    // Already injected or restricted page — ignore
  }
}

async function sendSearch(pattern, flags) {
  if (isRestricted) return;

  setLoadingState();

  if (!pattern.trim()) {
    updateMatchCount(0, false, null);
    return;
  }

  // Validate regex locally first
  try {
    // eslint-disable-next-line no-unused-vars
    const test = new RegExp(pattern, flags);
  } catch (err) {
    updateMatchCount(0, false, err.message);
    return;
  }

  const targetTabId = tabId;
  if (!targetTabId) return;

  await ensureContentScriptInjected(targetTabId);

  try {
    const response = await chrome.tabs.sendMessage(
      targetTabId,
      buildMessage(MSG_TYPES.SEARCH, { regex: pattern, flags })
    );

    if (response && response.payload) {
      currentMatchIndex = response.payload.count > 0 ? 0 : -1;
      updateMatchCount(response.payload.count, response.payload.capped, response.payload.error || null);
      if (response.payload.count > 0) {
        await sendNavigate(currentMatchIndex);
      }
      // Save to history on successful search
      if (!response.payload.error) {
        saveToHistory();
      }
    }
  } catch (err) {
    // Content script not available
    updateMatchCount(0, false, null);
  }
}

async function sendNavigate(index) {
  if (isRestricted || !tabId) return;

  try {
    const response = await chrome.tabs.sendMessage(
      tabId,
      buildMessage(MSG_TYPES.NAVIGATE, { index })
    );
    if (response && response.payload) {
      currentMatchIndex = response.payload.index;
      updateNavButtons();
    }
  } catch (err) {
    // Ignore
  }
}

// ── Search (debounced) ──

const debouncedSearch = debounce(async () => {
  const pattern = elements.regexInput.value;
  const flags = getFlags();
  await sendSearch(pattern, flags);
}, 300);

function triggerSearch() {
  debouncedSearch();
}

// ── Navigation ──

function goNext() {
  const newIndex = Math.min(currentMatchIndex + 1, totalMatchCount - 1);
  sendNavigate(newIndex);
}

function goPrev() {
  const newIndex = Math.max(currentMatchIndex - 1, 0);
  sendNavigate(newIndex);
}

// ── History ──

async function loadHistory() {
  try {
    const history = await getHistory();
    renderHistory(history);
  } catch (err) {
    // Silently fail — history is non-critical
  }
}

function renderHistory(history) {
  elements.historyList.innerHTML = '';

  for (const entry of history) {
    const li = document.createElement('li');
    li.className = 'history-item';
    li.dataset.pattern = entry.pattern;
    li.dataset.flags = entry.flags;

    const patternSpan = document.createElement('span');
    patternSpan.className = 'history-item-pattern';
    patternSpan.textContent = entry.pattern;

    const flagsSpan = document.createElement('span');
    flagsSpan.className = 'history-item-flags';
    flagsSpan.textContent = `/${entry.flags}`;

    li.appendChild(patternSpan);
    li.appendChild(flagsSpan);

    li.addEventListener('click', () => {
      restoreFromHistory(entry);
    });

    elements.historyList.appendChild(li);
  }
}

function restoreFromHistory(entry) {
  elements.regexInput.value = entry.pattern;

  // Set flag checkboxes from entry flags
  flagInputs.g.checked = entry.flags.includes('g');
  flagInputs.i.checked = entry.flags.includes('i');
  flagInputs.m.checked = entry.flags.includes('m');
  flagInputs.s.checked = entry.flags.includes('s');
  flagInputs.u.checked = entry.flags.includes('u');

  currentMatchIndex = -1;
  totalMatchCount = 0;
  triggerSearch();
}

async function saveToHistory() {
  const pattern = elements.regexInput.value.trim();
  if (!pattern) return;

  const flags = getFlags();
  try {
    await addPattern(pattern, flags);
  } catch (err) {
    // Silently fail
  }
}

async function handleClearHistory() {
  try {
    await clearHistory();
    elements.historyList.innerHTML = '';
  } catch (err) {
    // Silently fail
  }
}

// ── Restricted Page Handling ──

function isRestrictedUrl(url) {
  return (
    /^(chrome|chrome-extension|edge|about):\/\//i.test(url) ||
    /^https:\/\/chromewebstore\.google\.com\//i.test(url)
  );
}

function showRestrictedState() {
  isRestricted = true;
  elements.normalState.classList.add('hidden');
  elements.restrictedState.classList.remove('hidden');
}

function getRestrictedFlags() {
  return getFlags();
}

function performRestrictedSearch() {
  const text = pastedText;
  const pattern = elements.restrictedInput.value.trim();
  const flags = getRestrictedFlags();

  elements.restrictedError.textContent = '';

  if (!pattern) {
    elements.restrictedResults.innerHTML = '';
    return;
  }

  try {
    const result = searchText(text, pattern, flags);
    displayRestrictedResults(result);
  } catch (err) {
    elements.restrictedError.textContent = err.message;
    elements.restrictedResults.innerHTML = '';
  }
}

function displayRestrictedResults(result) {
  const container = elements.restrictedResults;

  if (result.count === 0) {
    container.innerHTML = '<div class="restricted-result-item">No matches found</div>';
    return;
  }

  let html = `<div class="restricted-result-item" style="font-weight:600;font-size:var(--text-small)">
    ${result.count} match${result.count !== 1 ? 'es' : ''} found
    ${result.capped ? ' (showing first ' + MAX_MATCHES + ')' : ''}
  </div>`;

  for (const match of result.matches) {
    const before = escapeHtml(match.contextBefore);
    const matched = escapeHtml(match.text);
    const after = escapeHtml(match.contextAfter);

    html += `<div class="restricted-result-item">
      <span class="restricted-result-context">${before}</span>
      <span class="restricted-result-match">${matched}</span>
      <span class="restricted-result-context">${after}</span>
    </div>`;
  }

  container.innerHTML = html;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ── Init ──

async function init() {
  // Get active tab
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (!tab) return;

    tabId = tab.id;
    const url = tab.url || '';

    if (isRestrictedUrl(url)) {
      showRestrictedState();
    }
  } catch (err) {
    // Tab API failed — show restricted UI as fallback
    showRestrictedState();
  }

  await loadHistory();
  elements.regexInput.focus();
}

// ── Event Listeners ──

// Regex input — debounced search
elements.regexInput.addEventListener('input', triggerSearch);

// Flag changes — re-trigger search
Object.values(flagInputs).forEach((input) => {
  input.addEventListener('change', () => {
    currentMatchIndex = -1;
    totalMatchCount = 0;
    triggerSearch();
  });
});

// Enter / Shift+Enter for navigation
elements.regexInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();

    if (totalMatchCount === 0) {
      // No search yet — trigger search then navigate to first match
      const pattern = elements.regexInput.value;
      const flags = getFlags();
      triggerSearch();

      // After search completes, navigate to first match
      // The sendSearch already navigates to index 0 if matches found
    } else {
      if (e.shiftKey) {
        goPrev();
      } else {
        goNext();
      }
    }
  }
});

// Navigation buttons
elements.prevBtn.addEventListener('click', goPrev);
elements.nextBtn.addEventListener('click', goNext);

// Open in Panel
elements.panelBtn.addEventListener('click', async () => {
  const pattern = elements.regexInput.value.trim();
  const flags = getFlags();

  try {
    await chrome.storage.session.set({
      regexFinderState: { regex: pattern, flags },
    });
    await chrome.sidePanel.open({ tabId });
    // Close popup — panel is now showing
    window.close();
  } catch (err) {
    // Ignore side panel errors
  }
});

// History clear
elements.clearHistoryBtn.addEventListener('click', handleClearHistory);

// Restricted page — paste area
elements.pasteArea.addEventListener('input', () => {
  pastedText = elements.pasteArea.value;
});

// Restricted page — search
elements.restrictedInput.addEventListener('input', () => {
  performRestrictedSearch();
});

elements.restrictedSearchBtn.addEventListener('click', () => {
  performRestrictedSearch();
});

elements.restrictedInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    performRestrictedSearch();
  }
});

// Save history and clear highlights on popup unload
window.addEventListener('beforeunload', () => {
  debouncedSearch.cancel();
  saveToHistory();
  // Clear highlights on the page when popup closes (unless panel is open)
  if (tabId) {
    chrome.tabs.sendMessage(tabId, buildMessage(MSG_TYPES.CLEAR, {}))
      .catch(() => {});
  }
});

// Also save on visibility change (backup for Chromium popup lifecycle)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    debouncedSearch.cancel();
    saveToHistory();
    if (tabId) {
      chrome.tabs.sendMessage(tabId, buildMessage(MSG_TYPES.CLEAR, {}))
        .catch(() => {});
    }
  }
});

// ── Start ──
init();
