import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { createBlockRenderer } from "@aksharp5/galley/react";

const Reply = createBlockRenderer<string, string>((text, language, stable) => (
  <p lang={language} aria-busy={!stable}>
    {text}
  </p>
));
const root = createRoot(document.querySelector("main")!);
Object.assign(window, {
  render(blocks: string[], streaming: boolean, language = "en") {
    flushSync(() =>
      root.render(<Reply blocks={blocks} streaming={streaming} context={language} />),
    );
  },
});
