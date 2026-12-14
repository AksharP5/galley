import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Galley } from "@aksharp5/galley/markdown";
import Markdown from "react-markdown";
import type { Components } from "react-markdown";
import { createBlockRenderer } from "@aksharp5/galley/react";

const Reply = createBlockRenderer<string, string>((text, language, stable) => (
  <p lang={language} aria-busy={!stable}>
    {text}
  </p>
));
const Batch = createBlockRenderer<string, undefined>((text) => <p>{text}</p>, "batch");
const Code = createBlockRenderer<string, undefined>(
  (text) => <span className="line">{text}</span>,
  "lines",
);
const components: Components = {
  strong: ({ children }) => <button>{children}</button>,
};
const root = createRoot(document.querySelector("main")!);
Object.assign(window, {
  markdown(content: string, streaming: boolean, baseline = false) {
    flushSync(() =>
      root.render(
        baseline ? (
          <Markdown components={components}>{content}</Markdown>
        ) : (
          <Galley content={content} components={components} streaming={streaming} />
        ),
      ),
    );
  },
  batch(blocks: string[], streaming: boolean) {
    flushSync(() =>
      root.render(<Batch blocks={blocks} context={undefined} streaming={streaming} />),
    );
  },
  code(lines: string[], native = false) {
    flushSync(() =>
      root.render(
        <pre data-wrap="true" style={{ whiteSpace: "pre-wrap" }}>
          <code>
            {native ? lines.join("\n") : <Code blocks={lines} context={undefined} streaming />}
          </code>
        </pre>,
      ),
    );
  },
  render(blocks: string[], streaming: boolean, language = "en") {
    flushSync(() =>
      root.render(<Reply blocks={blocks} streaming={streaming} context={language} />),
    );
  },
});
