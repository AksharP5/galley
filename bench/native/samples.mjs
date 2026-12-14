import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const trials = Array.from({ length: 21 }, () => []);
const input = readFileSync(0, "utf8");
for (const match of input.matchAll(/Galley (\d+) Sample (\d+) (direct|frame|galley) at (\d+)\. Checked versions: (\d+) (\d+)/g)) {
  const [, now, trial, , start, step, finish] = match.map(Number);
  const build = match[3];
  const rows = trials[trial];
  if (rows.length) {
    const last = rows.at(-1);
    assert.equal(last.build, build);
    assert.equal(last.start, start, "Combine only one app run at a time");
    assert.ok(!last.finish && step >= last.step, "An older update replaced the visible text");
  }
  rows.push({ build, now, start, step, finish });
}

for (const [trial, rows] of trials.entries()) {
  const last = rows.at(-1);
  assert.ok(rows.length > 1 && last.finish && last.step === 80, `Missing partial or final sample in trial ${trial}`);
  if (trial < 3) continue;
  const gaps = rows.slice(1).map((row, i) => row.now - rows[i].now);
  // Lag from the planned update time includes any delay in dispatching the input.
  const lag = rows.slice(0, -1).map((r) => r.now - r.start - (r.step - 1) * 8).sort((a, b) => a - b);
  console.log(JSON.stringify({
    trial, build: last.build,
    first: rows[0].now - last.start,
    partials: lag.length,
    p95: lag[Math.ceil(lag.length * 0.95) - 1],
    longestGap: Math.max(...gaps),
    finish: last.now - last.finish,
    total: last.now - last.start,
  }));
}
