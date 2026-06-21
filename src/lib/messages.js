/**
 * Shared message type constants for chrome.runtime.sendMessage communication.
 * Used by popup, side panel, and content script.
 */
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

export { MSG_TYPES, buildMessage };
