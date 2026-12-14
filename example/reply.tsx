import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createStream } from "@aksharp5/galley";
import { Galley } from "@aksharp5/galley/markdown";

const answer = [
  "The cache uses the **file name** as its key. Two projects can both have a file named `index.ts`.",
  "Include the workspace and relative path in the key. Encoding the pair avoids collisions when a path contains a separator.",
  '```ts\nconst key = JSON.stringify([workspace, path]);\ncache.set(key, result);\n```',
  "To test it, open both files, edit one, and check that the other still shows its own result.",
].join("\n\n");

function Reply() {
  const [content, setContent] = useState("");
  const [running, setRunning] = useState(true);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!running) return;
    const stream = createStream<string>(setContent);
    let received = "";
    function finish() {
      clearInterval(timer);
      stream.finish(received);
      setRunning(false);
    }
    stop.current = finish;
    const timer = setInterval(() => {
      received = answer.slice(0, received.length + 1);
      if (received === answer) finish();
      else stream.push(received);
    }, 10);
    return () => {
      stop.current = null;
      clearInterval(timer);
      stream.cancel();
    };
  }, [running]);

  return (
    <>
      <header>
        <strong>Galley</strong>
        <output>{running ? "Writing" : content === answer ? "Complete" : "Stopped"}</output>
        <button
          onClick={() => {
            if (running) return stop.current?.();
            setContent("");
            setRunning(true);
          }}
        >
          {running ? "Stop" : "Replay"}
        </button>
      </header>
      <h1>Why does switching projects show the wrong file?</h1>
      <details>
        <summary>Read cache.ts</summary>
        <pre><code>cache.set(name, result);</code></pre>
      </details>
      <article aria-label="Reply" aria-busy={running}>
        <Galley content={content} streaming={running} />
      </article>
    </>
  );
}

createRoot(document.querySelector("main")!).render(<Reply />);
