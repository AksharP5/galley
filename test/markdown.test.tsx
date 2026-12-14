import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import type { Components, Options } from "react-markdown";
import { Galley } from "../src/markdown";

test("a react-markdown reply can mount before the first token arrives", () => {
  const options: Options = { children: null };
  expect(renderToStaticMarkup(<Galley {...options} streaming />)).toBe("");
});

test("server rendering preserves custom renderer positions and Markdown's URL and HTML handling", () => {
  const source = "First **part**.\n\nTry [this](javascript:alert(1)) or <i>that</i>.";
  const components: Components = {
    a: ({ node, href, children }) => (
      <a
        href={href}
        data-line={node?.position?.start.line}
        data-offset={node?.position?.start.offset}
      >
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
    <Galley streaming allowElement={(_, index) => index === 0}>
      {source}
    </Galley>,
  );
  expect(html).toContain("First.");
  expect(html).not.toContain("Second.");
});

test("fences keep literal text, highlighter input and original positions", () => {
  const components: Components = {
    code: ({ node, children, className }) => (
      <code
        className={className}
        data-start={node?.position?.start.offset}
        data-end={node?.position?.end.offset}
        data-line={node?.position?.end.line}
        data-meta={JSON.stringify(node?.data)}
        data-kind={typeof children}
      >
        {children}
      </code>
    ),
  };
  const body = "const less = a < b;\n\n".repeat(128) + "<img src=x>\n";
  for (const fence of ["```", "~~~"]) {
    for (const tail of ["", "\n", "   " + fence, fence + "\n", fence + "\n\nDone."]) {
      const source = "Review **changes**.\n\n" + fence + "ts example\n" + body + tail;
      const content = fence === "~~~" ? source.replaceAll("\n", "\r\n") : source;
      const expected = renderToStaticMarkup(<Markdown components={components}>{content}</Markdown>);
      expect(
        renderToStaticMarkup(<Galley streaming components={components} content={content} />),
      ).toBe(expected);
    }
  }
});
