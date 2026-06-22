const MAX_HISTORY = 20;
const STORAGE_KEY = 'regexHistory';

/**
 * @typedef {Object} HistoryEntry
 * @property {string} pattern - Regex pattern string
 * @property {string} flags - Regex flags string
 * @property {number} timestamp - Unix timestamp in milliseconds
 */

/**
 * Get pattern history from chrome.storage.local.
 *
 * @returns {Promise<HistoryEntry[]>}
 */
function getHistory() {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get([STORAGE_KEY], (result) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(result[STORAGE_KEY] || []);
      }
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

    return new Promise((resolve, reject) => {
      chrome.storage.local.set({ [STORAGE_KEY]: updated }, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve();
        }
      });
    });
  });
}

/**
 * Clear all pattern history.
 *
 * @returns {Promise<void>}
 */
function clearHistory() {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set({ [STORAGE_KEY]: [] }, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve();
      }
    });
  });
}

export { getHistory, addPattern, clearHistory, MAX_HISTORY };
