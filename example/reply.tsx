import { useEffect, useState } from "react";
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

  useEffect(() => {
    if (!running) return;
    const stream = createStream<string>(setContent);
    let offset = 0;
    const timer = setInterval(() => {
      offset++;
      if (offset < answer.length) {
        stream.push(answer.slice(0, offset));
        return;
      }
      clearInterval(timer);
      stream.finish(answer);
      setRunning(false);
    }, 10);
    return () => {
      clearInterval(timer);
      stream.cancel();
    };
  }, [running]);

  return (
    <>
      <header>
        <output>{running ? "Writing" : content === answer ? "Complete" : "Stopped"}</output>
        <button
          onClick={() => {
            if (!running) setContent("");
            setRunning(!running);
          }}
        >
          {running ? "Stop" : "Replay"}
        </button>
      </header>
      <h1>Why does switching projects show the wrong file?</h1>
      <details>
        <summary>Read cache.ts</summary>
        <pre>cache.set(name, result);</pre>
      </details>
      <article aria-label="Reply" aria-busy={running}>
        <Galley content={content} streaming={running} />
      </article>
    </>
  );
}

createRoot(document.querySelector("main")!).render(<Reply />);
