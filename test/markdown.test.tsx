import { expect, test } from "bun:test";
import { Children, isValidElement } from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Gfm from "../src/gfm";
import type { Components, Options } from "../src/gfm";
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
  for (const fence of ["```", "~~~", "````", "~~~~~"]) {
    const nested = fence.length > 3 ? "```ts\nconst x = 1;\n```\n~~~\n" : "";
    for (const tail of ["", "\n", "   " + fence, fence + "\n", fence + "\n\nDone."]) {
      const source = "Review **changes**.\n\n" + fence + "ts example\n" + nested + body + tail;
      const content = fence.startsWith("~") ? source.replaceAll("\n", "\r\n") : source;
      const expected = renderToStaticMarkup(<Markdown components={components}>{content}</Markdown>);
      expect(
        renderToStaticMarkup(<Galley streaming components={components} content={content} />),
      ).toBe(expected);
    }
  }
});

test("code in a numbered step keeps the source ranges of the list and the next link", () => {
  const components: Components = {
    li: ({ node, children }) => <li data-tree={JSON.stringify(node)}>{children}</li>,
    a: ({ node, href, children }) => (
      <a href={href} data-line={node?.position?.start.line}>{children}</a>
    ),
  };
  const sample =
    "1. Add this file.\n\n   ```ts\n" +
    "   if (cache[0]) {\n     use(cache[0]);\n   }\n\n".repeat(4);
  for (const ending of ["   ", "   ```\n\n2. Check [the guide](/docs).", "\t```\n\nAfter."]) {
    const source = sample + ending;
    expect(renderToStaticMarkup(<Galley components={components}>{source}</Galley>)).toBe(
      renderToStaticMarkup(<Markdown components={components}>{source}</Markdown>),
    );
  }
});

test("server-rendered code matches react-markdown without separators between lines", () => {
  const text = "Example.\r\n\r\n```html\r\n<div>\r\n  Contents\r\n</div>";
  expect(renderToString(<Galley>{text}</Galley>)).toBe(renderToString(<Markdown>{text}</Markdown>));
});

test("literal text and ambiguous block boundaries agree with react-markdown", () => {
  const components: Components = {
    li: ({ node, children }) => <li data-end={node?.position?.end.offset}>{children}</li>,
    a: ({ node, href, children }) => (
      <a href={href} data-start={node?.position?.start.offset}>
        {children}
      </a>
    ),
  };
  for (const source of [
    "Résumé partagé\u00a0 \t ",
    "Read &amp; compare **both**.",
    "Use `Map<K, V>` when a < b.\n\nSee [this](/file).",
    "1. <!--\n\nStill inside -->\n\nLast",
    "See [the answer][key].\n\n> [key]: /found\n\nHere.\n\nDone.",
  ]) {
    expect(renderToStaticMarkup(<Galley components={components}>{source}</Galley>)).toBe(
      renderToStaticMarkup(<Markdown components={components}>{source}</Markdown>),
    );
  }
});

test("formatted paragraphs pass the same text and source ranges to custom renderers", () => {
  const components: Components = {
    p: ({ node, children }) => <p data-tree={JSON.stringify(node)}>{children}</p>,
  };
  const intro = "See [docs](/docs).\n\nRésumé **deux mots**. \t\r\n\r\n";
  for (const line of [
    "Use `Map<A, B>` and *compare* 𝓐 with **B**.",
    "[src/cache.ts](/src/cache.ts#L1) or [the guide](https://example.org/docs).",
    "See ![diagram](/image.png) and [captions](/text).",
    "Read `a\tb` with *trailing spaces* \t",
    "Read ` padded code ` and ***nested*** markup.",
    "Keep a**b**c, ``a`b`` and **unfinished",
  ]) {
    const source = intro + line + "\n\nDone.";
    expect(renderToStaticMarkup(<Galley components={components}>{source}</Galley>)).toBe(
      renderToStaticMarkup(<Markdown components={components}>{source}</Markdown>),
    );
  }
});

test("GFM paragraphs keep source ranges and recognize links as punctuation arrives", () => {
  const components: Components = {
    p: ({ node, children }) => (
      <p data-end={node?.position?.end.offset} data-text={node?.children[0]?.position?.end.offset}>
        {children}
      </p>
    ),
  };
  for (const line of [
    "Résumé partagé \t",
    "See [WWW.example.org](/local) and WWW.example.org",
    "Mail a@b.test",
    "Read ~old~",
  ]) {
    const text = "Earlier.\r\n\r\n" + line;
    expect(renderToStaticMarkup(<Gfm components={components}>{text}</Gfm>)).toBe(
      renderToStaticMarkup(
        <Markdown components={components} remarkPlugins={[remarkGfm]}>
          {text}
        </Markdown>,
      ),
    );
  }
});

test("GFM handles tables, autolinks, saved replies and custom pipelines", () => {
  const text = "See www.example.com and ~old~.\n\n- [x] Ready\n\nA | B\n--- | ---\nX | ~~Y~~";
  const components: Components = {
    td: ({ node, children }) => <td data-start={node?.position?.start.offset}>{children}</td>,
  };
  const expected = renderToStaticMarkup(
    <Markdown components={components} remarkPlugins={[remarkGfm]}>
      {text}
    </Markdown>,
  );
  for (const streaming of [true, false]) {
    expect(
      renderToStaticMarkup(
        <Gfm streaming={streaming} components={components}>
          {text}
        </Gfm>,
      ),
    ).toBe(expected);
  }

  // Explicit plugin options still apply, and filters see the whole document.
  const options: Options = {
    remarkPlugins: [[remarkGfm, { singleTilde: false }]],
    allowElement: (_, index, parent) => parent.type !== "root" || index === 0,
  };
  expect(renderToStaticMarkup(<Gfm {...options}>{text}</Gfm>)).toBe(
    renderToStaticMarkup(<Markdown {...options}>{text}</Markdown>),
  );
});

test("pasted rows preserve every cell, inline style and source range for host components", () => {
  const components: Components = {
    ul: ({ node, children }) => <ul data-tree={JSON.stringify(node)}>{children}</ul>,
    table: ({ node, children }) => <table data-tree={JSON.stringify(node)}>{children}</table>,
  };
  for (const rows of [
    "- One\n- Two\n- `file_name` in [docs](/doc)\n- **Third** item with `code`",
    "- One\n- Two\n- [x] Check [x](/file)",
    "- One\n- <!--\n- **Visible** item",
    "| A | B |\n|---|---:|\n| [src/a.ts](/src/a.ts#L1) | **two** |\n| 低 | `value` |",
    "| A | B |\n|---|---:|\n|",
    "\ufeffA | B\n--- | ---\n1 | 2\n3 | 4",
  ]) {
    const text = "Intro.\n\n## Results\n\n" + rows;
    const expected = renderToStaticMarkup(
      <Markdown components={components} remarkPlugins={[remarkGfm]}>
        {text}
      </Markdown>,
    );
    for (const streaming of [true, false]) {
      expect(
        renderToStaticMarkup(
          <Gfm streaming={streaming} components={components}>
            {text}
          </Gfm>,
        ),
      ).toBe(expected);
    }
  }
});

test("host components recognize lists and tables nested inside a quote", () => {
  const Table: Components["table"] = ({ children }) => <table>{children}</table>;
  const components: Components = {
    table: Table,
    blockquote: ({ children }) => (
      <blockquote>
        {Children.map(children, (child) => {
          if (!isValidElement(child)) return child;
          if (child.type === Table) return <section>{child}</section>;
          if (child.type === "ul") return <aside>{child}</aside>;
          return child;
        })}
      </blockquote>
    ),
  };
  const source = "> - First\n> - Next\n>\n> Path | Status\n> --- | ---\n> a.ts | done";
  const expected = renderToStaticMarkup(
    <Markdown components={components} remarkPlugins={[remarkGfm]}>
      {source}
    </Markdown>,
  );
  expect(expected).toContain("<section><table>");
  expect(expected).toContain("<aside><ul>");
  expect(renderToStaticMarkup(<Gfm components={components}>{source}</Gfm>)).toBe(expected);
});

test("local react-markdown options match react-markdown across direct and fallback paths", () => {
  const source =
    "Read [guide](/docs) and [app](t3://thread/1) with **bold** and <span>raw</span>.\n\n" +
    "```ts\nconst x = 1;\n```\n\n" +
    "| File | Note |\n| --- | ---: |\n| [a.ts](t3://file/a.ts) | **ok** |\n| b.ts | `done` |";
  const urlTransform = (url: string) => (url.startsWith("t3://") ? url : "/safe" + url);
  const optionSets: Options[] = [
    { urlTransform },
    { skipHtml: true },
    { allowedElements: ["p", "a", "strong", "pre", "code"] },
    { disallowedElements: ["a", "code"], unwrapDisallowed: true },
    { disallowedElements: ["pre", "strong"], unwrapDisallowed: false },
  ];
  for (const opts of optionSets) {
    const expected = renderToStaticMarkup(
      <Markdown remarkPlugins={[remarkGfm]} {...opts}>
        {source}
      </Markdown>,
    );
    for (const streaming of [true, false]) {
      expect(
        renderToStaticMarkup(
          <Gfm streaming={streaming} {...opts}>
            {source}
          </Gfm>,
        ),
      ).toBe(expected);
    }
  }
});

test("direct definitions, reference links, tight lists and pipe tables match AST positions", () => {
  const components: Components = {
    p: ({ node, children }) => <p data-tree={JSON.stringify(node)}>{children}</p>,
    ul: ({ node, children }) => <ul data-tree={JSON.stringify(node)}>{children}</ul>,
    table: ({ node, children }) => <table data-tree={JSON.stringify(node)}>{children}</table>,
    pre: ({ node, children }) => <pre data-tree={JSON.stringify(node)}>{children}</pre>,
  };
  for (const source of [
    "[a]: /first\n[b]: https://example.org/second\n\nRead [guide][a] and [B] with **bold**.\n\nNext [a].",
    "```ts\nconst a = 1;\n```",
    "```ts\n\n```",
    "```ts\r\nconst a = 1;\r\nconst b = 2;\r\n```",
    "- One\n- Two with *em* and `code`\n- Three [link](/three)",
    "| Col A | Col B | Col C |\n| --- | :--- | ---: |\n| [a.ts](/a) | **bold** | 1 |\n| b.ts | `code` | 2 |",
  ]) {
    const expected = renderToStaticMarkup(
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {source}
      </Markdown>,
    );
    for (const streaming of [true, false]) {
      expect(
        renderToStaticMarkup(
          <Gfm streaming={streaming} components={components}>
            {source}
          </Gfm>,
        ),
      ).toBe(expected);
    }
  }
});
