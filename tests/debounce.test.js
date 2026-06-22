import { describe, it, mock } from 'node:test';
import assert from 'node:assert';
import { debounce } from '../src/lib/debounce.js';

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

  it('cancel() prevents the pending invocation from firing', async () => {
    const fn = mock.fn();
    const debounced = debounce(fn, 50);

    debounced();
    debounced.cancel();

    await new Promise(resolve => setTimeout(resolve, 70));
    assert.strictEqual(fn.mock.callCount(), 0, 'should not call after cancel');
  });
});
