(() => {
  'use strict';

  const MARK_ATTR = 'data-regex-finder';
  const MAX_MATCHES = 1000;

  let currentMatches = [];
  let currentIndex = -1;

  // --- Text Node Walking ---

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
            // skip nodes that can't be split (edge case: overlapping ranges)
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

  function navigateToMatch(index) {
    if (currentIndex >= 0 && currentIndex < currentMatches.length) {
      currentMatches[currentIndex].classList.remove('regex-finder--active');
    }

    if (currentMatches.length === 0) {
      currentIndex = -1;
      return;
    }

    const clamped = Math.max(0, Math.min(currentMatches.length - 1, index));
    currentIndex = clamped;

    const mark = currentMatches[clamped];
    mark.classList.add('regex-finder--active');
    mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // --- Match Details for Side Panel ---

  function getMatchDetails(pattern, flags) {
    const CONTEXT = 40;
    const MAX = 1000;
    const results = [];
    let total = 0;

    try {
      const re = new RegExp(pattern, flags);
      const textNodes = getTextNodes();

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

      return { matches: results, count: total, capped: total > MAX };
    } catch (err) {
      return { matches: [], count: 0, capped: false, error: err.message };
    }
  }

  // --- Messaging ---

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type || !message.payload) return;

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

      case 'GET_MATCH_DETAILS': {
        const { regex: pat, flags: fl } = message.payload;
        const details = getMatchDetails(pat, fl);
        sendResponse({
          type: 'MATCH_DETAILS_RESULT',
          payload: details,
        });
        break;
      }
    }
  });
})();
