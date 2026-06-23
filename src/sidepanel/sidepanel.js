/**
 * Side Panel script for Regex Finder extension.
 * Displays a scrollable list of all regex matches with context, search toolbar,
 * navigation controls, and debounced search via content script communication.
 *
 * @module sidepanel
 */
import { debounce } from '../lib/debounce.js';
import { buildMessage, MSG_TYPES } from '../lib/messages.js';

// ── DOM References ──
const $ = (id) => document.getElementById(id);

const elements = {
  regexInput: $('regex-input'),
  flagsToggle: $('flags-toggle'),
  flagsPanel: $('flags-panel'),
  errorMsg: $('error-message'),
  capWarning: $('cap-warning'),
  prevBtn: $('prev-btn'),
  nextBtn: $('next-btn'),
  matchCounter: $('match-counter'),
  resultsList: $('results-list'),
};

const flagInputs = {
  g: $('flag-g'),
  i: $('flag-i'),
  m: $('flag-m'),
  s: $('flag-s'),
  u: $('flag-u'),
};

// ── State ──
let tabId = null;
let currentMatchIndex = -1;
let totalMatchCount = 0;
let matchDetails = [];
let hasInjected = false;

// ── Flag Helpers ──

function getFlags() {
  let flags = '';
  if (flagInputs.g.checked) flags += 'g';
  if (flagInputs.i.checked) flags += 'i';
  if (flagInputs.m.checked) flags += 'm';
  if (flagInputs.s.checked) flags += 's';
  if (flagInputs.u.checked) flags += 'u';
  return flags;
}

function setFlagsFromString(flags) {
  flagInputs.g.checked = flags.includes('g');
  flagInputs.i.checked = flags.includes('i');
  flagInputs.m.checked = flags.includes('m');
  flagInputs.s.checked = flags.includes('s');
  flagInputs.u.checked = flags.includes('u');
}

// ── UI Update Helpers ──

function setInputErrorState(isError, errorMessage) {
  const input = elements.regexInput;
  if (isError) {
    input.classList.add('regex-input--zero');
  } else {
    input.classList.remove('regex-input--zero');
  }
  elements.errorMsg.textContent = errorMessage || '';
}

function updateMatchCounter() {
  const { matchCounter } = elements;

  if (totalMatchCount === 0) {
    matchCounter.textContent = '0 matches';
    matchCounter.classList.add('match-counter--zero');
  } else {
    matchCounter.textContent = `${currentMatchIndex + 1} of ${totalMatchCount}`;
    matchCounter.classList.remove('match-counter--zero');
  }
}

function updateNavButtons() {
  const hasMatches = totalMatchCount > 0;
  elements.prevBtn.disabled = !hasMatches;
  elements.nextBtn.disabled = !hasMatches;
}

function setLoadingState() {
  elements.errorMsg.textContent = '';
  elements.regexInput.classList.remove('regex-input--zero');
}

function showCapWarning(capped) {
  elements.capWarning.classList.toggle('cap-warning--visible', !!capped);
}

// ── Results List Rendering ──

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderResults(matches) {
  const { resultsList } = elements;
  resultsList.innerHTML = '';

  if (matches.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No matches found';
    resultsList.appendChild(empty);
    return;
  }

  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const item = document.createElement('div');
    item.className = 'result-item';
    item.dataset.index = i;

    const numSpan = document.createElement('span');
    numSpan.className = 'result-num';
    numSpan.textContent = `${i + 1}.`;

    const textSpan = document.createElement('span');
    textSpan.className = 'result-text';

    const ctxBefore = document.createElement('span');
    ctxBefore.className = 'context';
    ctxBefore.textContent = escapeHtml(match.contextBefore);

    const matchHighlight = document.createElement('span');
    matchHighlight.className = 'match-highlight';
    matchHighlight.textContent = escapeHtml(match.text);

    const ctxAfter = document.createElement('span');
    ctxAfter.className = 'context';
    ctxAfter.textContent = escapeHtml(match.contextAfter);

    textSpan.appendChild(ctxBefore);
    textSpan.appendChild(matchHighlight);
    textSpan.appendChild(ctxAfter);

    item.appendChild(numSpan);
    item.appendChild(textSpan);

    item.addEventListener('click', () => {
      navigateToMatch(i);
    });

    resultsList.appendChild(item);
  }
}

function setActiveRow(index) {
  const items = elements.resultsList.querySelectorAll('.result-item');
  items.forEach((el, i) => {
    el.classList.toggle('result-item--active', i === index);
  });

  // Scroll the active row into view within the results list
  const active = items[index];
  if (active) {
    active.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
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
  setLoadingState();

  if (!pattern.trim()) {
    matchDetails = [];
    totalMatchCount = 0;
    currentMatchIndex = -1;
    renderResults([]);
    showCapWarning(false);
    setInputErrorState(false, null);
    updateMatchCounter();
    updateNavButtons();
    return;
  }

  // Validate regex locally first
  try {
    // eslint-disable-next-line no-unused-vars
    const test = new RegExp(pattern, flags);
  } catch (err) {
    matchDetails = [];
    totalMatchCount = 0;
    currentMatchIndex = -1;
    renderResults([]);
    showCapWarning(false);
    setInputErrorState(true, err.message);
    updateMatchCounter();
    updateNavButtons();
    return;
  }

  setInputErrorState(false, null);

  const targetTabId = tabId;
  if (!targetTabId) return;

  await ensureContentScriptInjected(targetTabId);

  try {
    // First, send SEARCH to perform highlighting and get count
    await chrome.tabs.sendMessage(
      targetTabId,
      buildMessage(MSG_TYPES.SEARCH, { regex: pattern, flags })
    );

    // Then, get match details for the results list
    const detailsResponse = await chrome.tabs.sendMessage(
      targetTabId,
      buildMessage(MSG_TYPES.GET_MATCH_DETAILS, { regex: pattern, flags })
    );

    if (detailsResponse && detailsResponse.payload) {
      const { matches, count, capped, error } = detailsResponse.payload;

      if (error) {
        matchDetails = [];
        totalMatchCount = 0;
        currentMatchIndex = -1;
        setInputErrorState(true, error);
        renderResults([]);
      } else {
        matchDetails = matches;
        totalMatchCount = count;
        currentMatchIndex = count > 0 ? 0 : -1;
        renderResults(matches);
        showCapWarning(capped);

        // Navigate to first match on the page
        if (count > 0) {
          await sendNavigate(0);
        }
      }

      updateMatchCounter();
      updateNavButtons();
    }
  } catch (err) {
    // Content script not available
    matchDetails = [];
    totalMatchCount = 0;
    currentMatchIndex = -1;
    renderResults([]);
    setInputErrorState(false, null);
    updateMatchCounter();
    updateNavButtons();
  }
}

async function sendNavigate(index) {
  if (!tabId) return;

  try {
    const response = await chrome.tabs.sendMessage(
      tabId,
      buildMessage(MSG_TYPES.NAVIGATE, { index })
    );
    if (response && response.payload) {
      currentMatchIndex = response.payload.index;
      setActiveRow(currentMatchIndex);
      updateMatchCounter();
      updateNavButtons();
    }
  } catch (err) {
    // Ignore
  }
}

function navigateToMatch(index) {
  if (index < 0 || index >= totalMatchCount) return;
  sendNavigate(index);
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
  navigateToMatch(newIndex);
}

function goPrev() {
  const newIndex = Math.max(currentMatchIndex - 1, 0);
  navigateToMatch(newIndex);
}

// ── Session State Restoration ──

async function restoreSessionState() {
  try {
    const state = await chrome.storage.session.get('regexFinderState');
    if (state && state.regexFinderState) {
      const { regex, flags } = state.regexFinderState;

      // Populate input and flags
      elements.regexInput.value = regex || '';
      if (flags) setFlagsFromString(flags);

      // Clear session state so it doesn't re-trigger
      await chrome.storage.session.remove('regexFinderState');

      // Trigger search if there's a pattern
      if (regex && regex.trim()) {
        triggerSearch();
      }
    }
  } catch (err) {
    // Session storage may not be available — ignore
  }
}

// ── Flags Toggle ──

function toggleFlagsPanel() {
  const panel = elements.flagsPanel;
  const toggle = elements.flagsToggle;
  const isHidden = panel.classList.contains('hidden');

  if (isHidden) {
    panel.classList.remove('hidden');
    toggle.setAttribute('aria-expanded', 'true');
  } else {
    panel.classList.add('hidden');
    toggle.setAttribute('aria-expanded', 'false');
  }
}

// ── Init ──

function isRestrictedUrl(url) {
  return /^(chrome|chrome-extension|edge|about):\/\//i.test(url) ||
         /^https:\/\/chromewebstore\.google\.com\//i.test(url);
}

async function init() {
  // Get active tab
  let isRestricted = false;
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (tab) {
      tabId = tab.id;
      if (isRestrictedUrl(tab.url || '')) {
        isRestricted = true;
      }
    }
  } catch (err) {
    // Tab API failed
  }

  if (isRestricted) {
    elements.resultsList.innerHTML = '<div class="empty-state">Content scripts are not allowed on this restricted page (chrome:// or similar).</div>';
    elements.regexInput.disabled = true;
    elements.regexInput.placeholder = 'Search unavailable on this page';
    elements.flagsToggle.disabled = true;
    return;
  }

  // Restore session state from popup
  await restoreSessionState();

  if (!elements.regexInput.value.trim()) {
    elements.regexInput.focus();
  }
}

// ── Event Listeners ──

// Regex input — debounced search
elements.regexInput.addEventListener('input', triggerSearch);

// Flags toggle
elements.flagsToggle.addEventListener('click', toggleFlagsPanel);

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

    if (totalMatchCount > 0) {
      if (e.shiftKey) {
        goPrev();
      } else {
        goNext();
      }
    } else {
      triggerSearch();
    }
  }
});

// Navigation buttons
elements.prevBtn.addEventListener('click', goPrev);
elements.nextBtn.addEventListener('click', goNext);

// Clear highlights when side panel closes
window.addEventListener('beforeunload', () => {
  debouncedSearch.cancel();
  if (tabId) {
    chrome.tabs.sendMessage(tabId, buildMessage(MSG_TYPES.CLEAR, {}))
      .catch(() => {});
  }
});

// ── Start ──
init();
