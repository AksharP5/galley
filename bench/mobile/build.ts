const { outputs, logs, success } = await Bun.build({
  entrypoints: ["bench/mobile/test.tsx"],
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
if (!success) throw new AggregateError(logs);
const script = (await outputs[0]!.text()).replaceAll("</script", "<\\/script");
const styles = await Bun.file("src/lines.css").text();
await Bun.write("bench/mobile/ios/Tests/Resources/reply.html", `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0}pre{white-space:pre-wrap;font-size:1em}${styles}</style>
<input aria-label="Draft"><main></main>
<script>${script}</script>`);
