/** Schedule a future display frame and return a function that cancels it. */
export type RequestFrame = (paint: () => void) => () => void;

const animationFrame: RequestFrame = (paint) => {
  const id = requestAnimationFrame(paint);
  return () => cancelAnimationFrame(id);
};

/**
 * One stream per independently rendered value. Push complete, replaceable snapshots.
 * Lifecycle events, approvals and other commands belong outside this queue.
 */
export function createStream<T>(
  render: (snapshot: T) => void,
  request: RequestFrame = animationFrame,
) {
  let stop: (() => void) | undefined;
  let pending: { value: T } | undefined;

  function paint() {
    stop = undefined;
    if (!pending) return;
    const { value } = pending;
    pending = undefined;
    push(value);
  }

  function push(value: T) {
    if (stop) {
      if (pending) pending.value = value;
      else pending = { value };
      return;
    }
    // Arm first so a render that triggers another update cannot recurse.
    stop = request(paint);
    render(value);
  }

  function cancel() {
    stop?.();
    stop = undefined;
    pending = undefined;
  }

  function finish(value: T) {
    cancel();
    render(value);
  }

  return { push, finish, cancel };
}
