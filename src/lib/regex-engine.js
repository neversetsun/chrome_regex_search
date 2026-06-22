/**
 * Regex search engine for finding text matches with context.
 * Used by both the content script (DOM highlighting) and popup (paste-text fallback).
 *
 * @module regex-engine
 */

const MAX_MATCHES = 1000;
const CONTEXT_CHARS = 40;

/**
 * @typedef {Object} Match
 * @property {string} text - The matched text
 * @property {number} startIndex - Start index in the original string
 * @property {number} endIndex - End index (exclusive) in the original string
 * @property {string} contextBefore - Up to CONTEXT_CHARS characters before the match
 * @property {string} contextAfter - Up to CONTEXT_CHARS characters after the match
 */

/**
 * @typedef {Object} SearchResult
 * @property {Match[]} matches - Array of matches (capped at MAX_MATCHES)
 * @property {number} count - Total number of matches found (may exceed matches.length)
 * @property {boolean} capped - Whether the result was capped at MAX_MATCHES
 */

/**
 * Search text with a regex pattern and return all matches with surrounding context.
 *
 * @param {string} text - The text to search
 * @param {string} pattern - RegExp pattern string (without delimiters)
 * @param {string} flags - RegExp flags string (e.g. 'gi')
 * @returns {SearchResult}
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
      // Prevent infinite loop on empty matches (e.g. /(?=a)/g)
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

/**
 * Build a Match object from a RegExp exec result.
 *
 * @param {string} text - The full source text
 * @param {RegExpExecArray} regexMatch - Result from regex.exec()
 * @returns {Match}
 */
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

export { searchText, MAX_MATCHES };
