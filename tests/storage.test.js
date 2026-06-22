import { describe, it, beforeEach, mock } from 'node:test';
import assert from 'node:assert';

// Mock chrome.storage.local before importing the module
global.chrome = {
  runtime: {},
  storage: {
    local: {
      get: mock.fn((keys, callback) => callback({ regexHistory: [] })),
      set: mock.fn((data, callback) => callback()),
    },
  },
};

const { getHistory, addPattern, clearHistory, MAX_HISTORY } = await import('../src/lib/storage.js');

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
    assert.deepStrictEqual(
      savedData[0],
      { pattern: 'new', flags: 'gi', timestamp: savedData[0].timestamp }
    );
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
    assert.strictEqual(savedData[0].pattern, 'b');
    assert.strictEqual(
      savedData[0].timestamp > existing[1].timestamp,
      true,
      'timestamp should update'
    );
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
