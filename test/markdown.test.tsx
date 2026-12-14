import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import type { Components } from "react-markdown";
import { Galley } from "../src/markdown";

test("server rendering preserves custom renderer positions and Markdown's URL and HTML handling", () => {
  const source = "First **part**.\n\nTry [this](javascript:alert(1)) or <i>that</i>.";
  const components: Components = {
    a: ({ node, href, children }) => (
      <a href={href} data-line={node?.position?.start.line} data-offset={node?.position?.start.offset}>
        {children}
      </a>
    ),
  };
  const html = renderToStaticMarkup(<Galley content={source} streaming components={components} />);
  expect(html).toEqual(renderToStaticMarkup(<Markdown components={components}>{source}</Markdown>));
  expect(html).toContain("&lt;i&gt;");
  expect(html).not.toContain("javascript:");
});

test("element filters see the entire reply, including the first paragraph", () => {
  const source = "First.\n\nSecond.";
  const html = renderToStaticMarkup(
    <Galley streaming allowElement={(_, index) => index === 0}>{source}</Galley>,
  );
  expect(html).toContain("First.");
  expect(html).not.toContain("Second.");
});
