import { createStream } from "./galley";

// Warm all three paths, then run every order once on the same device.
const modes = ["direct", "frame", "galley"];
const order = [0, 1, 2, 0, 1, 2, 2, 1, 0, 1, 2, 0, 0, 2, 1, 2, 0, 1, 1, 0, 2];

// Read these markers from native views. A late timer drains all snapshots
// due by that point so timer throttling cannot turn a burst into a trickle.
export function replay(deliver: (text: string, streaming: boolean) => void) {
  let streaming = true;
  const stream = createStream<string>((text) => deliver(text, streaming));
  let frame: number | undefined;
  let trial = 0;
  let timer: ReturnType<typeof setTimeout>;
  function start() {
    const method = modes[order[trial]!]!;
    streaming = true;
    const startTime = Date.now();
    let reply = `**Sample ${trial}** ${method} at ${startTime}. Checked versions:`;
    let step = 0;
    function tick() {
      const due = Math.min(80, Math.floor((Date.now() - startTime) / 8) + 1);
      while (step < due) {
        reply += " v" + String(++step).padStart(2, "0");
        if (step === 80) break;
        if (method === "direct") deliver(reply, true);
        if (method === "galley") stream.push(reply);
        if (method === "frame") {
          frame ??= requestAnimationFrame(() => {
            frame = undefined;
            deliver(reply, true);
          });
        }
      }
      if (step < 80) {
        timer = setTimeout(tick, Math.max(0, startTime + step * 8 - Date.now()));
        return;
      }
      streaming = false;
      const complete = reply + " Done" + Date.now();
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      if (method === "galley") stream.finish(complete);
      else deliver(complete, false);
      if (++trial < order.length) timer = setTimeout(start, 850);
    }
    tick();
  }
  timer = setTimeout(start, 1800);
  return () => {
    clearTimeout(timer);
    if (frame !== undefined) cancelAnimationFrame(frame);
    stream.cancel();
  };
}
