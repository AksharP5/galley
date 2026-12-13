import { createSolidTransformPlugin } from "@opentui/solid/bun-plugin";

const result = await Bun.build({
  entrypoints: ["./perf/stream.ts"],
  outdir: process.argv[2],
  target: "bun",
  minify: true,
  external: ["@opentui/core", "@opentui/core/*"],
  plugins: [createSolidTransformPlugin()],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
});
if (!result.success) throw new AggregateError(result.logs);
