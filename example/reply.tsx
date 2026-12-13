import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createStream } from "@aksharp5/galley";
import { createBlockRenderer } from "@aksharp5/galley/react";

type Block = { kind: "paragraph" | "code"; text: string };
const answer: Block[] = [
  {
    kind: "paragraph",
    text: "The cache uses the file name as its key. Two projects can both have a file named index.ts.",
  },
  {
    kind: "paragraph",
    text: "Include the workspace and relative path in the key. Encoding the pair avoids collisions when a path contains a separator.",
  },
  { kind: "code", text: "const key = JSON.stringify([workspace, path]);\ncache.set(key, result);" },
  {
    kind: "paragraph",
    text: "To test it, open both files, edit one, and check that the other still shows its own result.",
  },
];

const Blocks = createBlockRenderer<Block, null>((block) =>
  block.kind === "code" ? (
    <pre>
      <code>{block.text}</code>
    </pre>
  ) : (
    <p>{block.text}</p>
  ),
);

function Reply() {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    if (!running) return;
    const stream = createStream<Block[]>(setBlocks);
    let index = 0;
    let offset = 0;
    const timer = setInterval(() => {
      const block = answer[index]!;
      offset++;
      stream.push([...answer.slice(0, index), { ...block, text: block.text.slice(0, offset) }]);
      if (offset === block.text.length) {
        index++;
        offset = 0;
      }
      if (index === answer.length) {
        clearInterval(timer);
        stream.finish(answer);
        setRunning(false);
      }
    }, 10);
    return () => {
      clearInterval(timer);
      stream.cancel();
    };
  }, [running]);

  return (
    <>
      <header>
        <output>{running ? "Writing" : blocks === answer ? "Complete" : "Stopped"}</output>
        <button
          onClick={() => {
            if (!running) setBlocks([]);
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
        <Blocks blocks={blocks} context={null} streaming={running} />
      </article>
    </>
  );
}

createRoot(document.querySelector("main")!).render(<Reply />);
