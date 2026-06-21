import { describe, it } from 'node:test';
import assert from 'node:assert';
import { MSG_TYPES, buildMessage } from '../src/lib/messages.js';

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
