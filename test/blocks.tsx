import { Activity, Children, cloneElement, isValidElement, memo } from "react";
import type { ComponentProps, PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import Gfm from "@aksharp5/galley/gfm";
import remarkGfm from "remark-gfm";
import Galley from "@aksharp5/galley/markdown";
import type { Components } from "@aksharp5/galley/markdown";
import Markdown from "react-markdown";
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
const MemoMarkdown = memo(Markdown);

let buttonRenders = 0;
function Button({ children }: PropsWithChildren) {
  buttonRenders++;
  return <button>{children}</button>;
}

const components: Components = {
  strong: Button,
};
const quote: Components = {
  blockquote: ({ children }) => (
    <blockquote>
      {Children.map(children, (pre) => {
        if (!isValidElement<ComponentProps<"pre">>(pre) || pre.type !== "pre") return pre;
        const code = pre.props.children;
        if (!isValidElement<ComponentProps<"code">>(code) || code.type !== "code") return pre;
        const ref = (el: HTMLElement | null) => {
          if (el) el.dataset.copied = el.textContent;
        };
        return cloneElement(
          pre,
          {},
          code.props.className ? (
            cloneElement(code, { ref })
          ) : (
            <code ref={ref} dangerouslySetInnerHTML={{ __html: "<em>Loading</em>" }} />
          ),
        );
      })}
    </blockquote>
  ),
};
const gfmComponents: Components = {
  ...components,
  p: ({ node, ...props }) => <p data-offset={node?.position?.start.offset} {...props} />,
  li: ({ node, ...props }) => <li data-offset={node?.position?.start.offset} {...props} />,
  tbody: ({ node, ...props }) => (
    <tbody data-rows={node?.children.filter((child) => child.type === "element").length} {...props} />
  ),
  th: ({ node, ...props }) => <th data-offset={node?.position?.start.offset} {...props} />,
  td: ({ node, ...props }) => <td data-offset={node?.position?.start.offset} {...props} />,
};
const root = createRoot(document.querySelector("main")!);
Object.assign(window, {
  overrides(tail: string, editable: boolean) {
    const strong = editable ? Button : "strong";
    buttonRenders = 0;
    flushSync(() =>
      root.render(
        <>
          <Gfm components={{ strong }} streaming={false}>
            **Saved**
          </Gfm>
          <Gfm components={{ strong }} remarkPlugins={[remarkGfm]}>
            {"**Live**\n\n" + tail}
          </Gfm>
        </>,
      ),
    );
    return buttonRenders;
  },
  quoted(text: string) {
    flushSync(() => root.render(<Galley content={text} components={quote} />));
  },
  background(text: string, hidden: boolean) {
    flushSync(() =>
      root.render(
        <Activity mode={hidden ? "hidden" : "visible"}>
          <Galley>{text}</Galley>
        </Activity>,
      ),
    );
  },
  markdown(
    content: string,
    streaming?: boolean,
    baseline: boolean | "memo" = false,
    history?: string[],
  ) {
    const Parser = baseline === "memo" ? MemoMarkdown : Markdown;
    const reply = (text: string, live: boolean | undefined, key: number) =>
      baseline ? (
        <Parser key={key} components={components}>
          {text}
        </Parser>
      ) : (
        <Galley key={key} components={components} streaming={live}>
          {text}
        </Galley>
      );
    flushSync(() => {
      const active = reply(content, streaming, -1);
      root.render(history ? [...history.map((text, i) => reply(text, false, i)), active] : active);
    });
  },
  gfm(text: string, baseline = false, streaming = true) {
    const Renderer = baseline ? Markdown : Gfm;
    flushSync(() =>
      root.render(
        <Renderer
          components={gfmComponents}
          remarkPlugins={[remarkGfm]}
          {...(baseline ? {} : { streaming })}
        >
          {text}
        </Renderer>,
      ),
    );
  },
  filtered(text: string, baseline = false) {
    const Renderer = baseline ? Markdown : Gfm;
    const urlTransform = (url: string) => (url.startsWith("t3://") ? url : url);
    flushSync(() =>
      root.render(
        <Renderer
          components={{ strong: Button }}
          remarkPlugins={[remarkGfm]}
          urlTransform={urlTransform}
          disallowedElements={["img"]}
          skipHtml
        >
          {text}
        </Renderer>,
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
