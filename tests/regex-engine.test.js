import { describe, it } from 'node:test';
import assert from 'node:assert';
import { searchText } from '../src/lib/regex-engine.js';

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
    const multiText = 'start\nend';
    const result = searchText(multiText, 'start.end', 'gs');
    // Without 's' flag, '.' wouldn't match '\n'. With 's', it does.
    assert.strictEqual(result.matches.length, 1);
    assert.strictEqual(result.matches[0].text, 'start\nend');
  });

  it('works with unicode flag for unicode categories', () => {
    const result = searchText('café résumé', '\\w+', 'gu');
    assert.ok(result.matches.length >= 3);
  });
});
