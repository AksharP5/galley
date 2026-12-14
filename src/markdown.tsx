"use client";

import type { Nodes, Root } from "hast";
import type { Root as MarkdownRoot } from "mdast";
import { cloneElement, isValidElement, memo, useMemo, useState } from "react";
import type { ComponentProps } from "react";
import Markdown from "react-markdown";
import type { ExtraProps, Options } from "react-markdown";

export type GalleyProps = Omit<Options, "children"> & {
  streaming?: boolean | undefined;
} & ({ content: string; children?: never } | { children?: Options["children"]; content?: never });

// Custom renderers can read node.position. Keep coordinates relative to the full message.
function positions(offset: number, lines: number) {
  function shift(node: Nodes) {
    if (node.position) {
      for (const point of [node.position.start, node.position.end]) {
        point.line += lines;
        if (point.offset !== undefined) point.offset += offset;
      }
    }
    if ("children" in node) node.children.forEach(shift);
  }
  return () => (root: Root) => shift(root);
}

// A flush-left fence has no indentation to strip. Parse its info string normally,
// then supply literal code as text, never as Markdown or HTML.
function literalCode(text: string, needsPosition: boolean) {
  if (!text.startsWith("```") && !text.startsWith("~~~")) return;
  const header = /^(`{3}(?!`)[^`\n]*|~{3}(?!~)[^\n]*)\n/.exec(text)?.[0];
  if (!header || /\0|\r(?!\n)/.test(text)) return;
  const body = text.slice(header.length);
  const close =
    body.includes(header.slice(0, 3)) &&
    (header[0] === "`"
      ? /(?:^|\r?\n) {0,3}`{3,}[ \t]*(?=\r?\n|$)/
      : /(?:^|\r?\n) {0,3}~{3,}[ \t]*(?=\r?\n|$)/
    ).exec(body);
  const end = close ? header.length + close.index + close[0].length : text.length;
  if (end < text.length && /[^\r\n]/.test(text.slice(end))) return;
  const value = close
    ? body.slice(0, close.index)
    : body.slice(0, body.endsWith("\r\n") ? -2 : body.endsWith("\n") ? -1 : undefined);

  function restore() {
    return (tree: MarkdownRoot) => {
      const code = tree.children[0];
      if (code?.type !== "code") throw new Error("Expected a fenced code block");
      code.value = value;
      if (needsPosition && code.position) {
        let line = 1;
        for (let i = text.indexOf("\n"); i >= 0 && i < end; i = text.indexOf("\n", i + 1)) line++;
        code.position.end = {
          line,
          column: end - text.lastIndexOf("\n", end - 1),
          offset: end,
        };
      }
    };
  }
  return { header, restore };
}

// Markdown supplies a trailing newline even while the last line is still changing.
// Give that line its own text node. Keep complete lines that arrive together in
// one node, so selecting code survives an append without a React child per token.
function CodeLines({ text }: { text: string }) {
  const end = text.lastIndexOf("\n", text.length - 2) + 1;
  const [cuts, setCuts] = useState<number[]>(() => (end ? [end] : []));
  const previous = cuts.at(-1) ?? 0;
  if (end > previous) {
    // Keep the former last line separate even when a whole batch follows it.
    const first = text.indexOf("\n", previous) + 1;
    setCuts(first < end ? [...cuts, first, end] : [...cuts, end]);
  } else if (end < previous) {
    // The third closing backtick removes the first two from the code.
    // Keep earlier text nodes intact when the visible code gets shorter.
    const retained = cuts.filter((cut) => cut < end && text[cut - 1] === "\n");
    if (end) retained.push(end);
    setCuts(retained);
  }
  const parts = [];
  let start = 0;
  for (const cut of cuts) {
    if (text[cut - 1] !== "\n") continue; // A correction moved this line break.
    // The synthetic LF can become a real CRLF. Keep the separator with the
    // following text so this change leaves the selected line untouched.
    const next = cut - (text[cut - 2] === "\r" ? 2 : 1);
    parts.push(text.slice(start, next));
    start = next;
  }
  parts.push(text.slice(start, -1), text.slice(-1));
  return parts;
}

function CodeBlock({ node, children, ...props }: ComponentProps<"pre"> & ExtraProps) {
  if (
    isValidElement<ComponentProps<"code">>(children) &&
    children.type === "code" &&
    typeof children.props.children === "string"
  ) {
    children = cloneElement(children, {}, <CodeLines text={children.props.children} />);
  }
  return <pre {...props}>{children}</pre>;
}

const Part = memo(function Part({
  text,
  offset,
  lines,
  components,
}: {
  text: string;
  offset: number;
  lines: number;
  components: Options["components"];
}) {
  const customCode = Boolean(components?.pre || components?.code);
  const code = literalCode(text, customCode);

  return (
    <>
      {offset > 0 && "\n"}
      <Markdown
        components={customCode ? components : { ...components, pre: CodeBlock }}
        remarkPlugins={code ? [code.restore] : undefined}
        rehypePlugins={components && offset ? [positions(offset, lines)] : undefined}
      >
        {code?.header ?? text}
      </Markdown>
    </>
  );
});

// A new, unindented block after a blank line can stand alone. Keep list
// continuations with the list and leave nested fences and HTML to CommonMark.
const continuation = /^(?:$|\s|(?:[-+*]|\d{1,9}[.)])(?:\s|$))/;
const fence = /^(`{3,}(?![^`\n]*`)|~{3,})/;
const closer = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
const ambiguous = /<|`{3,}|~{3,}/;

interface Boundary {
  end: number;
  offset: number;
  lines: number;
}

// A small V8 substring can retain the entire snapshot it came from. Copy
// short sections before React can memoize a different snapshot per paragraph.
function section(text: string, start: number, end = text.length) {
  const value = text.slice(start, end);
  return value.length * 2 < text.length ? (" " + value).slice(1) : value;
}

interface History {
  prefix: string;
  lines: number;
  parts: { text: string; offset: number; lines: number }[];
}

const empty: History = { prefix: "", lines: 0, parts: [] };

// Only the suffix after a confirmed boundary needs scanning. An edit,
// a list continuation or a late definition can invalidate a previous cut.
function advance(text: string, history: History): History {
  const tail = text.slice(history.prefix.length);
  const reference = text.includes("]:") ? text.indexOf("[") : -1;
  if (
    text.slice(0, history.prefix.length) !== history.prefix ||
    (reference >= 0 && reference <= history.prefix.length) ||
    (history.prefix &&
      (/\n\r?\n$/.test(history.prefix) ? continuation.test(tail) : !fence.test(tail)))
  ) {
    history = empty;
  }
  let start = history.prefix.length;
  if (
    text.startsWith("\ufeff") ||
    (text.indexOf("\n\n", start) < 0 &&
      text.indexOf("\n\r\n", start) < 0 &&
      text.indexOf("\n```", start) < 0 &&
      text.indexOf("\n~~~", start) < 0)
  )
    return history;
  let lines = history.lines;
  let last: Boundary | undefined;
  let open: string | undefined;
  let blank = false;
  let content = false;
  let contentEnd = start;
  while (start < text.length) {
    const end = text.indexOf("\n", start);
    const lineEnd = end < 0 ? text.length : text[end - 1] === "\r" ? end - 1 : end;
    const line = text.slice(start, lineEnd);
    if (line.includes("\r")) break;
    if (open) {
      const close = closer.exec(line)?.[1];
      if (close && close.startsWith(open)) open = undefined;
    } else if (!line) {
      blank = content;
    } else {
      if (reference >= 0 && reference <= (end < 0 ? text.length : end)) break;
      // A top-level fence can also interrupt a paragraph without a blank line.
      open = fence.exec(line)?.[1];
      if (content && (open || (blank && !continuation.test(line))))
        last = { end: contentEnd, offset: start, lines };
      blank = false;
      if (!content && /\S/.test(line)) content = true;
      if (!open && ambiguous.test(line)) break;
    }
    if (!blank) contentEnd = lineEnd;
    if (end < 0) break;
    start = end + 1;
    lines++;
  }
  if (!last) return history;
  // Parse existing history in one pass rather than mounting a component per paragraph.
  const offset = history.prefix.length;
  return {
    prefix: text.slice(0, last.offset),
    lines: last.lines,
    parts: history.parts.concat({
      text: section(text, offset, last.end),
      offset,
      lines: history.lines,
    }),
  };
}

/** Pass the complete Markdown source on each update. Use one React key per reply. */
export const Galley = memo(function Galley({
  content,
  children,
  streaming = true,
  components,
  remarkPlugins,
  rehypePlugins,
  ...options
}: GalleyProps) {
  const text = content ?? children ?? "";
  const [hasStreamed, setHasStreamed] = useState(streaming);
  if (streaming && !hasStreamed) setHasStreamed(true);
  // Plugin pipelines and filters can observe the whole document. Empty
  // plugin lists (common with conditional integrations) change nothing.
  if (
    !hasStreamed ||
    remarkPlugins?.length ||
    rehypePlugins?.length ||
    Object.values(options).some((value) => value != null)
  ) {
    return (
      <Markdown
        components={components}
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        {...options}
      >
        {text}
      </Markdown>
    );
  }
  return <Streaming text={text} components={components} />;
});

export default Galley;

function Streaming({ text, components }: { text: string; components: Options["components"] }) {
  const [history, setHistory] = useState(() => advance(text, empty));
  const next = advance(text, history);
  if (next !== history) setHistory(next);

  const parts = useMemo(
    () =>
      history.parts.map((part, index) => <Part key={index} {...part} components={components} />),
    [history, components],
  );
  const offset = history.prefix.length;
  return [
    ...parts,
    <Part
      key={parts.length}
      text={section(text, offset)}
      offset={offset}
      lines={history.lines}
      components={components}
    />,
  ];
}
