import { expect, test } from "bun:test";
import { createStream } from "../src/index";

function display() {
  const pending = new Set<() => void>();
  return {
    request(paint: () => void) {
      pending.add(paint);
      return () => {
        pending.delete(paint);
      };
    },
    frame() {
      for (const paint of [...pending]) {
        pending.delete(paint);
        paint();
      }
    },
    pending,
  };
}

test("a burst presents its first and latest snapshot, then goes idle", () => {
  const clock = display();
  const seen: string[] = [];
  const stream = createStream<string>((value) => seen.push(value), clock.request);
  stream.push("first");
  stream.push("first draft");
  stream.push("corrected");
  expect(seen).toEqual(["first"]);
  clock.frame();
  expect(seen).toEqual(["first", "corrected"]);
  clock.frame();
  expect(clock.pending.size).toBe(0);
  stream.push("next");
  expect(seen.at(-1)).toBe("next");
});

test("finish and cancellation survive suspended frames and a new message", () => {
  const clock = display();
  const seen: string[] = [];
  const stream = createStream<string>((value) => seen.push(value), clock.request);
  stream.push("open");
  stream.push("stale");
  stream.finish("final");
  expect(seen).toEqual(["open", "final"]);
  expect(clock.pending.size).toBe(0);
  stream.push("new");
  stream.push("discard");
  stream.cancel();
  clock.frame();
  expect(seen).toEqual(["open", "final", "new"]);
});

test("a render can synchronously invalidate itself, including to undefined", () => {
  const clock = display();
  const seen: Array<string | undefined> = [];
  const stream = createStream<string | undefined>((value) => {
    seen.push(value);
    if (value === "loading") stream.push(undefined);
  }, clock.request);
  stream.push("loading");
  expect(seen).toEqual(["loading"]);
  clock.frame();
  expect(seen).toEqual(["loading", undefined]);
});
