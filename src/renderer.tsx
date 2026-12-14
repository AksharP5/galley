"use client";

import type { Nodes, Root } from "hast";
import type { Root as MarkdownRoot, List, Nodes as MarkdownNodes } from "mdast";
import { cloneElement, isValidElement, memo, useMemo, useState } from "react";
import type { ComponentProps } from "react";
import Markdown from "react-markdown";
import type { ExtraProps, Options } from "react-markdown";

export type GalleyProps = Omit<Options, "children"> & {
  streaming?: boolean | undefined;
} & ({ content: string; children?: never } | { children?: Options["children"]; content?: never });

// Custom renderers can read node.position. Keep coordinates relative to the full message.
function shift(node: Nodes | MarkdownNodes, offset: number, lines: number) {
  if (node.position) {
    for (const point of [node.position.start, node.position.end]) {
      point.line += lines;
      if (point.offset !== undefined) point.offset += offset;
    }
  }
  if ("children" in node) for (const child of node.children) shift(child, offset, lines);
}

function positions(offset: number, lines: number) {
  return () => (root: Root) => shift(root, offset, lines);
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

// Keep React Markdown's paragraph mounted if later text adds formatting.
// A single literal line needs no tokenizer or source positions.
const paragraph: Options["remarkPlugins"] = [
  function () {
    this.parser = (text): MarkdownRoot => {
      let end = text.length;
      while (text[end - 1] === " " || text[end - 1] === "\t") end--;
      return {
        type: "root",
        children: [{ type: "paragraph", children: [{ type: "text", value: text.slice(0, end) }] }],
      };
    };
  },
];

type Plugins = NonNullable<Options["remarkPlugins"]>;

interface Rendering {
  components: Options["components"];
  plugins: Plugins;
}

// A late definition may turn earlier text into a link. Resolve the document
// once and put its top-level nodes back in the same mounted React subtrees.
function resolveLinks(text: string, history: History, plugins: Plugins) {
  const starts = [...history.parts.map((part) => part.offset), history.prefix.length];
  let blocks: Root["children"][] | undefined;
  const reuse: Plugins[number] = function () {
    if (blocks) this.parser = (): MarkdownRoot => ({ type: "root", children: [] });
  };
  function split(children: Root["children"]) {
    const groups: Root["children"][] = starts.map(() => []);
    let i = 0;
    for (const child of children) {
      const offset = child.position?.start.offset;
      while (offset !== undefined && offset >= (starts[i + 1] ?? Infinity)) i++;
      groups[i]!.push(child);
    }
    return groups;
  }
  return starts.map(
    (_, index): Options => ({
      children: text,
      remarkPlugins: [...plugins, reuse],
      rehypePlugins: [
        () => (root: Root) => {
          blocks ??= split(root.children);
          root.children = blocks[index]!;
        },
      ],
    }),
  );
}

// Reuse complete, single-line items before the one still growing. Keep the
// next marker in the comparison since it can change the kind of list.
const listMarker = /^(?:[-+*]|\d{1,9}[.)])[ \t]/m;
function listParser(): Plugins[number] {
  let saved:
    | {
        prefix: string;
        offset: number;
        lines: number;
        before: MarkdownRoot["children"];
        list: List;
      }
    | undefined;

  return function () {
    // This plugin runs after remark-parse and before conversion to HTML.
    const parse = this.parser!;
    this.parser = (text, file) => {
      const head = saved && text.slice(0, saved.prefix.length) === saved.prefix ? saved : undefined;
      const tree = parse(text.slice(head?.offset ?? 0), file) as MarkdownRoot;
      const list = tree.children.at(-1);
      if (
        list?.type !== "list" ||
        !list.position ||
        list.spread ||
        (head && tree.children.length !== 1) ||
        list.children.some(
          ({ position }) =>
            position?.start.column !== 1 || position.start.line !== position.end.line,
        )
      ) {
        saved = undefined;
        return head ? parse(text, file) : tree;
      }
      if (head) {
        shift(list, head.offset, head.lines);
        list.position.start = head.list.position!.start;
        list.start = head.list.start;
        list.children = head.list.children.concat(list.children);
        tree.children = head.before.concat(list);
      }
      const start = list.children.at(-1)?.position?.start;
      if (start?.offset && list.children.length > 1 && start.offset !== head?.offset) {
        const bullet = listMarker.exec(text.slice(start.offset));
        if (bullet?.index === 0) {
          saved = {
            prefix: text.slice(0, start.offset + bullet[0].length),
            offset: start.offset,
            lines: start.line - 1,
            before: tree.children.slice(0, -1),
            list: { ...list, children: list.children.slice(0, -1) },
          };
        }
      }
      return tree;
    };
  };
}

const Part = memo(function Part({
  text,
  offset,
  lines,
  linked,
  components,
  plugins,
}: Rendering & {
  text: string;
  offset: number;
  lines: number;
  linked: Options | undefined;
}) {
  const customCode = Boolean(components?.pre || components?.code);
  let source = linked;
  if (!source) {
    const plain =
      !plugins.length && !components?.p && /^\p{L}/u.test(text) && !/[\0\\`*_\[<&\r\n]/.test(text);
    const code = literalCode(text, customCode);
    source = {
      children: code?.header ?? text,
      remarkPlugins: code ? [...plugins, code.restore] : plain ? paragraph : plugins,
      rehypePlugins: !plain && components && offset ? [positions(offset, lines)] : undefined,
    };
  }
  return (
    <>
      {!linked && offset > 0 && "\n"}
      <Markdown
        {...source}
        components={customCode ? components : { ...components, pre: CodeBlock }}
      />
    </>
  );
});

// A new, unindented block after a blank line can stand alone. Keep list
// continuations with the list and leave nested fences and HTML to CommonMark.
const continuation = /^(?:$|\s|(?:[-+*]|\d{1,9}[.)])(?:\s|$))/;
const fence = /^(`{3,}(?![^`\n]*`)|~{3,})/;
const closer = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
// Only a block opener can carry raw HTML or a fence across a blank line.
// Inline code such as `Map<K, V>` and comparisons are local to the paragraph.
const ambiguous = /<|`{3,}|~{3,}/;
const prose = /^(?:\p{L}|`(?!``))/u;
// A definition can start inside nested lists or quotes, even with a multiline label.
const definitionStart = /^[ \t>0-9.)*+-]*\[/m;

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
function advance(text: string, history: History, gfm: boolean): History | null {
  const { prefix } = history;
  if (prefix) {
    const tail = text.slice(prefix.length);
    // V8 compares long slices faster than a startsWith loop on each token.
    if (
      text.slice(0, prefix.length) !== prefix ||
      (/\n\r?\n$/.test(prefix) ? continuation.test(tail) : !fence.test(tail))
    ) {
      // Rewind to the last unchanged section. A streamed "1" becoming "1."
      // should not move focus or clear a selection in earlier paragraphs.
      let same = 0;
      while (same < prefix.length && prefix[same] === text[same]) same++;
      let index = history.parts.length - 1;
      while (history.parts[index]!.offset > same) index--;
      if (!index) return empty;
      const { offset, lines } = history.parts[index]!;
      return { prefix: text.slice(0, offset), lines, parts: history.parts.slice(0, index) };
    }
  }
  const tail = text.slice(history.prefix.length);
  const reference =
    (tail.includes("[") || tail.includes("]:")) && text.includes("]:") && definitionStart.test(text)
      ? text.indexOf("[")
      : -1;
  // GFM numbers footnotes across the reply and generates a single footer.
  if (gfm && reference >= 0 && text.includes("[^")) return prefix ? null : history;
  // Keep earlier parts mounted when a definition reaches across a cut.
  if (history.prefix && reference >= 0 && reference <= history.prefix.length) return null;
  const through = reference < 0 ? -1 : Math.max(text.lastIndexOf("["), text.lastIndexOf("]:"));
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
  let definitions = false;
  let contentEnd = start;
  while (start < text.length) {
    const end = text.indexOf("\n", start);
    const lineEnd = end < 0 ? text.length : text[end - 1] === "\r" ? end - 1 : end;
    const line = text.slice(start, lineEnd);
    if (line.includes("\r")) break;
    // A definition can change an earlier link and can produce no visible
    // output. Resume splitting after a visible block beyond the last link.
    if (reference >= 0 && start <= through && lineEnd >= reference) {
      definitions = true;
      content = false;
    }
    if (open) {
      const close = closer.exec(line)?.[1];
      if (close && close.startsWith(open)) open = undefined;
    } else if (!line) {
      if (start > through) definitions = false;
      blank = content;
    } else {
      // A top-level fence can also interrupt a paragraph without a blank line.
      open = fence.exec(line)?.[1];
      if (content && (open || (blank && !continuation.test(line))))
        last = { end: contentEnd, offset: start, lines };
      blank = false;
      if (!content && !definitions && /\S/.test(line)) content = true;
      if (!open && ambiguous.test(line) && !prose.test(line)) break;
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

export function createMarkdown(gfm?: Plugins[number]) {
  const plugins = gfm ? [gfm] : [];
  return memo(function Galley({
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
    // Only the unconfigured GFM preset has known section boundaries.
    // Other plugins and filters can observe the whole document.
    if (
      !hasStreamed ||
      (remarkPlugins?.length && (remarkPlugins.length !== 1 || remarkPlugins[0] !== gfm)) ||
      rehypePlugins?.length ||
      Object.values(options).some((value) => value != null)
    ) {
      if (
        gfm &&
        !remarkPlugins?.some((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === gfm)
      ) {
        remarkPlugins = [gfm, ...(remarkPlugins ?? [])];
      }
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
    return <Streaming text={text} components={components} plugins={plugins} />;
  });
}

function Streaming({ text, components, plugins }: Rendering & { text: string }) {
  const gfm = plugins.length > 0;
  const [history, setHistory] = useState(() => advance(text, empty, gfm) ?? empty);
  const next = advance(text, history, gfm);
  if (next && next !== history) setHistory(next);
  const linked = !next ? resolveLinks(text, history, plugins) : undefined;

  const parts = useMemo(
    () =>
      history.parts.map((part, index) => (
        <Part
          key={index}
          {...part}
          linked={linked?.[index]}
          components={components}
          plugins={plugins}
        />
      )),
    [history, components, plugins, linked],
  );
  const offset = history.prefix.length;
  const tail = section(text, offset);
  const list = !linked && tail.includes("\n") && !tail.includes("]:") && listMarker.test(tail);
  const active = useMemo(() => (list ? [...plugins, listParser()] : plugins), [list, plugins]);
  return [
    ...parts,
    <Part
      key={parts.length}
      plugins={active}
      linked={linked?.[parts.length]}
      text={tail}
      offset={offset}
      lines={history.lines}
      components={components}
    />,
  ];
}
