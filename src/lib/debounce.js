/**
 * Creates a debounced version of a function that delays invocation
 * until `delay` milliseconds have elapsed since the last call.
 *
 * The returned function has a `.cancel()` method to clear any pending
 * invocation (useful for cleanup on unmount / popup close).
 *
 * @param {Function} fn - The function to debounce
 * @param {number} delay - Milliseconds to wait
 * @returns {Function & { cancel(): void }} Debounced function with cancel method
 */
function debounce(fn, delay) {
  let timerId = null;

  function debounced(...args) {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
    timerId = setTimeout(() => {
      timerId = null;
      fn.apply(this, args);
    }, delay);
  }

  debounced.cancel = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  return debounced;
}

export { debounce };
