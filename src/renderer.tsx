"use client";

import type { Element, Root } from "hast";
import type { Paragraph as MarkdownParagraph, Root as MarkdownRoot, Text } from "mdast";
import { memo, useMemo, useState } from "react";
import Markdown from "react-markdown";
import type { Options } from "react-markdown";
import { CodeBlock, Paragraph } from "./elements.js";
import { createGroups } from "./groups.js";
import { createRowParser, RowContainer, shift, wrapRows } from "./rows.js";
import type { Plugins } from "./rows.js";

export type GalleyProps = Omit<Options, "children"> & {
  streaming?: boolean | undefined;
} & ({ content: string; children?: never } | { children?: Options["children"]; content?: never });

function sectionTree(offset: number, lines: number) {
  return () => (root: Root) => {
    if (offset) shift(root, offset, lines);
    wrapRows(root);
  };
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

function lineRange(end: number) {
  return {
    start: { line: 1, column: 1, offset: 0 },
    end: { line: 1, column: end + 1, offset: end },
  };
}

// Keep React Markdown's paragraph mounted if later text adds formatting.
// Trailing spaces belong to the paragraph but fall outside its text node.
function paragraph(positions: boolean): Plugins {
  return [
    function () {
      this.parser = (text): MarkdownRoot => {
        let end = text.length;
        while (text[end - 1] === " " || text[end - 1] === "\t") end--;
        const content: Text = { type: "text", value: text.slice(0, end) };
        const block: MarkdownParagraph = { type: "paragraph", children: [content] };
        if (positions) {
          block.position = lineRange(text.length);
          content.position = lineRange(end);
        }
        return { type: "root", children: [block] };
      };
    },
  ];
}

interface Section {
  text: string;
  offset: number;
  lines: number;
  linked?: Options;
}

// A late definition may turn earlier text into a link. Resolve the document
// once and put its top-level nodes back in the same mounted React subtrees.
function resolveLinks(text: string, parts: Section[], plugins: Plugins): Section[] {
  // A plugin that closes over parts would retain every earlier parse through
  // the linked options. Keep just the boundaries and which sections can change.
  const spans = parts.map((part, index, sections) => ({
    start: part.offset,
    linked: index === sections.length - 1 || part.linked !== undefined || part.text.includes("["),
  }));
  let blocks: Root["children"][] | undefined;
  const reuse: Plugins[number] = function () {
    if (blocks) this.parser = (): MarkdownRoot => ({ type: "root", children: [] });
  };
  function split(children: Root["children"]) {
    // Unpositioned newlines belong to the following section. GFM puts
    // its unpositioned footnote footer at the very end of the document.
    const groups: Root["children"][] = [];
    let start = children.length;
    for (let i = spans.length - 1; i >= 0; i--) {
      const end = start;
      const span = spans[i]!;
      while (start && (children[start - 1]!.position?.start.offset ?? Infinity) >= span.start)
        start--;
      if (span.linked) groups[i] = children.slice(start, end);
    }
    return groups;
  }
  return parts.map((part, index) => {
    if (!spans[index]!.linked) return part;
    return {
      ...part,
      linked: {
        children: text,
        remarkPlugins: [...plugins, reuse],
        rehypePlugins: [
          () => (root: Root) => {
            blocks ??= split(root.children);
            root.children = blocks[index]!.slice();
            wrapRows(root);
          },
        ],
      },
    };
  });
}

function useRenderer(plugins: Plugins, components: Options["components"]) {
  // Existing row elements can only be reused with the same component mappings.
  return useMemo(() => {
    const customCode = Boolean(components?.pre || components?.code);
    // A host can inspect or clone its JSX children and attach refs. Only
    // manage the text of native paragraphs and code outside those subtrees.
    function prepare(parent: Root | Element) {
      for (let i = 0; i < parent.children.length; i++) {
        const child = parent.children[i]!;
        if (child.type !== "element") continue;
        const tag = child.tagName;
        if (components && Object.hasOwn(components, tag)) continue;
        if (tag === "p" || (tag === "pre" && !customCode)) {
          parent.children[i] = { ...child, tagName: "galley-" + tag };
        } else if (/^(?:blockquote|li|(?:galley-)?[ou]l|section)$/.test(tag)) {
          const container = { ...child, children: child.children.slice() };
          prepare(container);
          parent.children[i] = container;
        }
      }
    }
    return {
      plugins,
      prepare: () => prepare,
      customCode,
      positions: Boolean(components),
      paragraph: paragraph(Boolean(components?.p)),
      parseRows: createRowParser(plugins),
      components: {
        "galley-p": Paragraph,
        "galley-pre": CodeBlock,
        ...components,
        "galley-ul": RowContainer,
        "galley-ol": RowContainer,
        "galley-table": RowContainer,
      },
    };
  }, [components, plugins]);
}

const Part = memo(function Part({
  text,
  offset,
  lines,
  linked,
  renderer,
}: Section & { renderer: ReturnType<typeof useRenderer> }) {
  const { plugins, customCode, parseRows } = renderer;
  const code = linked ? undefined : literalCode(text, customCode);
  const rows = parseRows(linked || code ? undefined : text, offset, lines);
  let source = linked ?? rows;
  if (!source) {
    // GFM needs a table delimiter, task, footnote, strike or autolink.
    // Escapes and character references can introduce autolink punctuation.
    const gfm = !code && plugins.length && /[~:@&|\\\[]|www\./i.test(text) ? plugins : undefined;
    const plain = !gfm && /^\p{L}/u.test(text) && !/[\0\\`*_\[<&\r\n]/.test(text);
    source = {
      children: code?.header ?? text,
      remarkPlugins: code ? [code.restore] : plain ? renderer.paragraph : gfm,
      rehypePlugins:
        (!plain && !code) || (renderer.positions && offset) ? [sectionTree(offset, lines)] : undefined,
    };
  }
  return (
    <>
      {!linked && offset > 0 && "\n"}
      <Markdown
        {...source}
        components={renderer.components}
        rehypePlugins={[...(source.rehypePlugins ?? []), renderer.prepare]}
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
  parts: Section[];
}

const empty: History = { prefix: "", lines: 0, parts: [] };

// Only the suffix after a confirmed boundary needs scanning. An edit,
// a list continuation or a late definition can invalidate a previous cut.
function advance(text: string, history: History, plugins: Plugins): History | null {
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
      const parts = history.parts.slice(0, index);
      const kept = text.slice(0, offset);
      return {
        prefix: kept,
        lines,
        parts: history.parts.slice(index).some((part) => part.linked)
          ? resolveLinks(kept, parts, plugins)
          : parts,
      };
    }
  }
  const tail = text.slice(history.prefix.length);
  const reference =
    (tail.includes("[") || tail.includes("]:")) && text.includes("]:") && definitionStart.test(text)
      ? text.indexOf("[")
      : -1;
  // GFM numbers footnotes across the reply and generates a single footer.
  if (plugins.length && reference >= 0 && text.includes("[^")) return prefix ? null : history;
  // Keep earlier parts mounted when a definition reaches across a cut.
  const linkedAcrossParts = prefix.length > 0 && reference >= 0 && reference <= prefix.length;
  const through = reference < 0 ? -1 : Math.max(text.lastIndexOf("["), text.lastIndexOf("]:"));
  let start = history.prefix.length;
  if (
    text.startsWith("\ufeff") ||
    (text.indexOf("\n\n", start) < 0 &&
      text.indexOf("\n\r\n", start) < 0 &&
      text.indexOf("\n```", start) < 0 &&
      text.indexOf("\n~~~", start) < 0)
  )
    return linkedAcrossParts ? null : history;
  // On a large first render, keep the paragraphs after the last possible
  // reference separate. A late definition can then leave them mounted.
  const marker = prefix ? -1 : text.lastIndexOf("[");
  let afterReference: Boundary | undefined;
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
      if (start > through) {
        definitions = false;
        // The earlier sections already contribute visible content, even
        // if the last section consists entirely of definitions.
        if (linkedAcrossParts) content = true;
      }
      blank = content;
    } else {
      // A top-level fence can also interrupt a paragraph without a blank line.
      open = fence.exec(line)?.[1];
      if (content && (open || (blank && !continuation.test(line)))) {
        last = { end: contentEnd, offset: start, lines };
        if (marker >= 0 && start > marker) afterReference ??= last;
      }
      blank = false;
      if (!content && !definitions && /\S/.test(line)) content = true;
      if (!open && ambiguous.test(line) && !prose.test(line)) break;
    }
    if (!blank) contentEnd = lineEnd;
    if (end < 0) break;
    start = end + 1;
    lines++;
  }
  if (!last) return linkedAcrossParts ? null : history;
  // Parse existing history in one pass rather than mounting a component per paragraph.
  const offset = history.prefix.length;
  const first = afterReference ?? last;
  const parts = history.parts.concat({
    text: section(text, offset, first.end),
    offset,
    lines: history.lines,
  });
  if (first !== last) {
    parts.push({
      text: section(text, first.offset, last.end),
      offset: first.offset,
      lines: first.lines,
    });
  }
  const settled = text.slice(0, last.offset);
  // A definition and the paragraphs referring to it now form one stable prefix.
  return {
    prefix: settled,
    lines: last.lines,
    parts: linkedAcrossParts ? resolveLinks(settled, parts, plugins) : parts,
  };
}

export function createMarkdown(gfm?: NonNullable<Options["remarkPlugins"]>[number]) {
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

const Sections = createGroups<Section, ReturnType<typeof useRenderer>>(
  function Sections({ blocks, context }) {
    return blocks.map((part, index) => <Part key={index} {...part} renderer={context} />);
  },
);

function Streaming({
  text,
  components,
  plugins,
}: {
  text: string;
  components: Options["components"];
  plugins: Plugins;
}) {
  const [history, setHistory] = useState(() => advance(text, empty, plugins) ?? empty);
  const next = advance(text, history, plugins);
  if (next && next !== history) setHistory(next);

  const renderer = useRenderer(plugins, components);
  const offset = history.prefix.length;
  const parts = history.parts.concat({ text: section(text, offset), offset, lines: history.lines });
  return (
    <Sections
      blocks={next ? parts : resolveLinks(text, parts, plugins)}
      context={renderer}
      streaming
    />
  );
}
