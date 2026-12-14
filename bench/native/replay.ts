import { createStream } from "./galley";

// The native probes read these markers from the actual TextViews. Use the device's
// wall clock in both runtimes so the test includes the JS-to-native handoff.
export function replay(deliver: (text: string, streaming: boolean) => void) {
  let streaming = true;
  const stream = createStream<string>((text) => deliver(text, streaming));
  let trial = 0;
  let timer: ReturnType<typeof setTimeout>;
  function start() {
    // One warm-up per variant, then four pairs reversing order each time.
    const queued = trial % 4 === 1 || trial % 4 === 2;
    streaming = true;
    const startTime = Date.now();
    let reply = `**Sample ${trial}** at ${startTime}. Checked versions:`;
    let step = 0;
    function tick() {
      reply += " v" + String(++step).padStart(2, "0");
      if (queued) stream.push(reply);
      else deliver(reply, true);
      if (step < 80) {
        timer = setTimeout(tick, Math.max(0, startTime + step * 8 - Date.now()));
        return;
      }
      streaming = false;
      const complete = reply + " Done" + Date.now();
      if (queued) stream.finish(complete);
      else deliver(complete, false);
      if (++trial < 10) timer = setTimeout(start, 850);
    }
    tick();
  }
  // Let the initial Markdown and code-action check settle before the warm-ups.
  timer = setTimeout(start, 1800);
  return () => {
    clearTimeout(timer);
    stream.cancel();
  };
}
