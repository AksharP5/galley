"use client";

import type { Element, Root } from "hast";
import type { Nodes as MarkdownNodes, Root as MarkdownRoot } from "mdast";
import { memo, useMemo, useState } from "react";
import Markdown from "react-markdown";
import type { Options } from "react-markdown";
import { CodeBlock, Paragraph } from "./elements.js";
import { createGroups } from "./groups.js";
import { documentParser } from "./prose.js";
import { createRowParser, RowContainer, shift, wrapRows } from "./rows.js";
import type { Plugins } from "./rows.js";

export type GalleyProps = Omit<Options, "children"> & {
  streaming?: boolean | undefined;
} & ({ content: string; children?: never } | { children?: Options["children"]; content?: never });

function sectionTree(offset: number, lines: number, separate = false) {
  return () => (root: Root) => {
    if (offset || lines) shift(root, offset, lines);
    wrapRows(root);
    if (separate && root.children.length) root.children.unshift({ type: "text", value: "\n" });
  };
}

const fence = /^(`{3,}(?![^`\n]*`)|~{3,})/;
const closer = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

function closingFence(body: string, marker: string) {
  if (!body.includes(marker)) return;
  // A longer example can contain a complete shorter fence as literal text.
  for (const match of body.matchAll(/(?:^|\r?\n) {0,3}(`{3,}|~{3,})[ \t]*(?=\r?\n|$)/g)) {
    if (match[1]!.startsWith(marker)) return match;
  }
}

// A flush-left fence has no indentation to strip. Parse its info string normally,
// then supply literal code as text, never as Markdown or HTML.
function literalCode(text: string, needsPosition: boolean) {
  const marker = fence.exec(text)?.[1];
  if (!marker) return;
  const first = text.indexOf("\n");
  if (first < 0 || /\0|\r(?!\n)/.test(text)) return;
  const header = text.slice(0, first + 1);
  const body = text.slice(header.length);
  const close = closingFence(body, marker);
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

interface Section {
  text: string;
  offset: number;
  lines: number;
  linked?: Options;
}

interface Definition {
  id: string;
  source: string;
  lines: number;
}

interface References {
  definitions?: Definition[] | undefined;
}

interface Resolved {
  references?: References | undefined;
  parts: Section[];
  footer?: Section | undefined;
}

// Keep remark's exact syntax, including escapes and titles. The start of
// a nested definition excludes its list or quote marker, but continuation
// lines can still contain those markers and need the original context.
function readDefinitions(tree: MarkdownRoot, source: string) {
  const labels: Definition[] = [];
  function collect(nodes: MarkdownNodes[], nested = false) {
    for (const node of nodes) {
      if (node.type === "list" || node.type === "listItem" || node.type === "blockquote") {
        if (!collect(node.children, true)) return false;
      }
      if (node.type !== "definition") continue;
      const { start, end } = node.position!;
      if (nested && start.line !== end.line) return false;
      labels.push({
        id: /^[\w.-]+$/.test(node.identifier) ? node.identifier : "",
        source: section(source, start.offset!, end.offset!) + "\n",
        lines: end.line - start.line + 1,
      });
    }
    return true;
  }
  if (collect(tree.children) && labels.length) return labels;
}

function withDefinitions(part: Section, labels: Definition[], plugins: Plugins): Options {
  // A simple ASCII label has to occur literally in an ASCII reference.
  // Leave Unicode case folding and multiline labels to remark.
  const ids = /[^\x00-\x7f]/.test(part.text)
    ? undefined
    : new Set(part.text.toLowerCase().match(/[\w.-]+/g));
  let prefix = "";
  let lines = 0;
  for (const label of labels) {
    if (label.id && ids && !ids.has(label.id)) continue;
    prefix += label.source;
    lines += label.lines;
  }
  if (prefix) {
    prefix += "\n";
    lines++;
  }
  return {
    children: prefix + part.text,
    remarkPlugins: plugins,
    rehypePlugins: [sectionTree(part.offset - prefix.length, part.lines - lines, true)],
  };
}

// A late definition can change earlier links. Parse the sections with brackets
// together, then put their nodes back in the same mounted React subtrees.
function resolveLinks(
  text: string,
  parts: Section[],
  plugins: Plugins,
  history?: History,
): Resolved {
  // An ordinary reference cannot change an earlier link. New definitions
  // and footnotes can change what came before, including the footer.
  const references: References =
    history?.references &&
    !text.includes("]:", history.prefix.length) &&
    !(plugins.length && text.includes("[^"))
      ? history.references
      : {};
  if (history && references.definitions) {
    for (let i = history.parts.length; i < parts.length; i++) {
      const part = parts[i]!;
      if (part.text.includes("[") && !literalCode(part.text, false)) {
        part.linked = withDefinitions(part, references.definitions, plugins);
      }
    }
    return { parts, references };
  }
  // Retaining parts inside a plugin would keep every earlier parse alive.
  let source = "";
  let lines = 0;
  const spans = parts.map((part, index, sections) => {
    const next = sections[index + 1];
    const linked = part.text.includes("[") && !literalCode(part.text, false);
    const start = source.length;
    const span = { start, offset: part.offset, skipped: part.offset - start, lines, linked };
    if (linked) source += text.slice(part.offset, next?.offset);
    else if (next) {
      // A blank line keeps a skipped paragraph from joining its neighbors.
      source += "\n";
      lines += next.lines - part.lines - 1;
    }
    return span;
  });
  const footnotes = plugins.length > 0 && source.includes("[^");
  let blocks: Root["children"][] | undefined;
  const reuse: Plugins[number] = function () {
    if (blocks) {
      this.parser = (): MarkdownRoot => ({ type: "root", children: [] });
      return;
    }
    return (tree: MarkdownRoot) => {
      if (!footnotes) references.definitions ??= readDefinitions(tree, source);
      // Shift positions before GFM moves footnote text to the end.
      let i = 0;
      for (const node of tree.children) {
        const start = node.position?.start.offset ?? 0;
        while (start >= (spans[i + 1]?.start ?? Infinity)) i++;
        const span = spans[i]!;
        if (span.skipped) shift(node, span.skipped, span.lines);
      }
    };
  };
  function split(children: Root["children"]) {
    // Unpositioned newlines belong to the following section. GFM puts
    // its unpositioned footnote footer at the very end of the document.
    const groups: Root["children"][] = [];
    let start = children.length;
    if (footnotes) {
      while (start && !children[start - 1]!.position) start--;
      groups[spans.length] = children.slice(start);
    }
    for (let i = spans.length - 1; i >= 0; i--) {
      const end = start;
      const span = spans[i]!;
      while (start && (children[start - 1]!.position?.start.offset ?? Infinity) >= span.offset)
        start--;
      if (!span.linked) continue;
      const nodes = children.slice(start, end);
      if (!start && end && span.skipped) nodes.unshift({ type: "text", value: "\n" });
      groups[i] = nodes;
    }
    return groups;
  }
  function options(index: number): Options {
    return {
      children: source,
      remarkPlugins: [...plugins, reuse],
      rehypePlugins: [
        () => (root: Root) => {
          blocks ??= split(root.children);
          root.children = blocks[index]!.slice();
          wrapRows(root);
        },
      ],
    };
  }
  return {
    references,
    parts: parts.map((part, i) => (spans[i]!.linked ? { ...part, linked: options(i) } : part)),
    footer: footnotes
      ? { text: "", offset: 0, lines: 0, linked: options(spans.length) }
      : undefined,
  };
}

const plain = documentParser(false);
const positioned = documentParser(true);

// An inline components={{p: Paragraph}} can be new on every token while
// every tag still renders with the same component.
function sameComponents(a: Options["components"], b: Options["components"]) {
  if (a === b) return true;
  if (!a || !b) return false;
  const current: Record<string, unknown> = b;
  const entries = Object.entries(a);
  return (
    entries.length === Object.keys(b).length &&
    entries.every(([tag, component]) => Object.hasOwn(b, tag) && current[tag] === component)
  );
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
    const prepareTree = () => prepare;
    return {
      customCode,
      parser: (text: string) => parserFor(text, plugins, components),
      prepare: prepareTree,
      local: [sectionTree(0, 0), prepareTree],
      parseRows: createRowParser(plugins, positioned),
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

const gfmSyntax = /[~:@&|\\\[]|www\./i;

const words = /^\p{L}[^\0\\`*_\[<&\r\n]*$/u;

function parserFor(text: string, plugins: Plugins, components: Options["components"]) {
  // Escapes and character references can introduce autolink punctuation.
  if (plugins.length && gfmSyntax.test(text)) return plugins;
  // A plain paragraph only exposes positions to a custom paragraph renderer.
  if (!components || (!components.p && words.test(text))) return plain;
  return positioned;
}

const Part = memo(function Part({
  text,
  offset,
  lines,
  linked,
  renderer,
}: Section & { renderer: ReturnType<typeof useRenderer> }) {
  const code = linked ? undefined : literalCode(text, renderer.customCode);
  const rows = renderer.parseRows(linked || code ? undefined : text, offset, lines);
  const source = linked ?? rows;
  const parser = source?.remarkPlugins ?? (code ? [code.restore] : renderer.parser(text));
  let tree: Options["rehypePlugins"] = renderer.local;
  if (source?.rehypePlugins) tree = [...source.rehypePlugins, renderer.prepare];
  else if (offset && parser !== plain) tree = [sectionTree(offset, lines), renderer.prepare];
  return (
    <>
      {!linked && offset > 0 && "\n"}
      <Markdown components={renderer.components} remarkPlugins={parser} rehypePlugins={tree}>
        {source?.children ?? code?.header ?? text}
      </Markdown>
    </>
  );
});

// A new, unindented block after a blank line can stand alone. Keep list
// continuations with the list and leave nested fences and HTML to CommonMark.
const continuation = /^(?:$|\s|(?:[-+*]|\d{1,9}[.)])(?:\s|$))/;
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

interface History extends Resolved {
  prefix: string;
  lines: number;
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
        ...(history.parts.slice(index).some((part) => part.linked)
          ? resolveLinks(kept, parts, plugins)
          : { parts, footer: history.footer, references: history.references }),
      };
    }
  }
  const tail = text.slice(history.prefix.length);
  // An unfinished label cannot refer to an earlier definition yet.
  const lastBracket = tail.lastIndexOf("]");
  const reference =
    lastBracket >= 0 &&
    (tail.includes("[") || tail.includes("]:")) &&
    text.includes("]:") &&
    definitionStart.test(text)
      ? text.indexOf("[")
      : -1;
  // Brackets in a standalone code sample cannot change earlier links.
  if (reference >= 0 && literalCode(tail, false)) return history;
  // Keep earlier parts mounted when a definition reaches across a cut.
  const linkedAcrossParts = prefix.length > 0 && reference >= 0 && reference <= prefix.length;
  // GFM creates one footer for the whole reply, including the live part.
  const footnotes = plugins.length > 0 && reference >= 0 && text.includes("[^");
  const resolve = linkedAcrossParts || footnotes;
  // Ordinary links only depend on definitions. A later footnote reference
  // can also add a backlink to the shared footer.
  const lastLabel = prefix.length + lastBracket;
  const through = reference < 0 ? -1 : footnotes ? lastLabel : text.lastIndexOf("]:");
  const visibleStart =
    linkedAcrossParts || (reference >= 0 && through < lastLabel && prose.test(tail));
  let start = history.prefix.length;
  if (
    text.startsWith("\ufeff") ||
    (text.indexOf("\n\n", start) < 0 &&
      text.indexOf("\n\r\n", start) < 0 &&
      text.indexOf("\n```", start) < 0 &&
      text.indexOf("\n~~~", start) < 0)
  )
    return resolve ? null : history;
  // On first open, let a run of prose before or after a table, code sample
  // or link use the simpler parser. Both cuts must be safe independently.
  let seenSyntax = false;
  let beforeSyntax: Boundary | undefined;
  let afterSyntax: Boundary | undefined;
  let lines = history.lines;
  let last: Boundary | undefined;
  let open: string | undefined;
  let blank = false;
  let content = false;
  let closed = false;
  let definitions = false;
  let contentEnd = start;
  while (start < text.length) {
    const end = text.indexOf("\n", start);
    const lineEnd = end < 0 ? text.length : text[end - 1] === "\r" ? end - 1 : end;
    const line = text.slice(start, lineEnd);
    if (line.includes("\r")) break;
    // A section with only definitions produces no visible output.
    if (reference >= 0 && start <= through && lineEnd >= reference) {
      definitions = true;
      content = false;
    }
    if (open) {
      const close = closer.exec(line)?.[1];
      if (close && close.startsWith(open)) {
        closed = true;
        open = undefined;
      }
    } else if (!line) {
      // Previous sections or the opening paragraph are already visible.
      if (visibleStart && start > through) content = true;
      blank = true;
    } else {
      // A paragraph like "Read [docs]." is visible even when it contains
      // the last link. Indented text can still belong to a footnote.
      if (
        definitions &&
        blank &&
        !/^[ \t]/.test(line) &&
        (start > through || (lineEnd > through && prose.test(line)))
      )
        definitions = false;
      // A top-level fence can also interrupt a paragraph without a blank line.
      open = fence.exec(line)?.[1];
      // Even across references, a fence can stand alone after visible prose.
      // A bare definition renders nothing and must not leave a leading newline.
      const visible =
        content ||
        closed ||
        (open && definitions && start > prefix.length && (linkedAcrossParts || prose.test(tail)));
      if (visible && (open || (blank && !continuation.test(line)))) {
        // Keep both ends of a finished example so later links can skip it.
        if (reference >= 0) beforeSyntax = closed ? last : undefined;
        last = { end: contentEnd, offset: start, lines };
        if (seenSyntax) afterSyntax ??= last;
      }
      closed = false;
      blank = false;
      if (!content && !definitions && /\S/.test(line)) content = true;
      if (!open && ambiguous.test(line) && !prose.test(line)) break;
    }
    if (
      !prefix &&
      line &&
      (!prose.test(line) || /[\\_\[<&]/.test(line) || (plugins.length && gfmSyntax.test(line)))
    ) {
      if (!seenSyntax && reference < 0) beforeSyntax = last;
      seenSyntax = true;
      afterSyntax = undefined;
    }
    if (!blank) contentEnd = lineEnd;
    if (end < 0) break;
    start = end + 1;
    lines++;
  }
  if (!last) return resolve ? null : history;
  // Mount at most two sections for existing history, even in a long reply.
  const offset = history.prefix.length;
  const first = afterSyntax && afterSyntax !== last ? afterSyntax : beforeSyntax ?? last;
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
    ...(reference >= 0
      ? resolveLinks(settled, parts, plugins, history)
      : { parts, footer: history.footer, references: history.references }),
  };
}

export function createMarkdown(gfm?: NonNullable<Options["remarkPlugins"]>[number]) {
  const plugins = gfm ? documentParser(true, [gfm]) : [];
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
    const configured = Boolean(
      (remarkPlugins?.length && (remarkPlugins.length !== 1 || remarkPlugins[0] !== gfm)) ||
        rehypePlugins?.length ||
        Object.values(options).some((value) => value != null),
    );
    const active = configured ? undefined : components;
    const [previous, setPrevious] = useState(() => active);
    const overrides = sameComponents(previous, active) ? previous : active;
    if (previous !== overrides) setPrevious(() => overrides);

    const reply = useMemo(() => {
      if (configured) return;
      if (hasStreamed) return <Streaming text={text} components={overrides} plugins={plugins} />;
      const code = literalCode(text, Boolean(overrides));
      const parser = code ? [code.restore] : parserFor(text, plugins, overrides);
      return (
        <Markdown components={overrides} remarkPlugins={parser}>
          {code?.header ?? text}
        </Markdown>
      );
    }, [configured, hasStreamed, text, overrides]);
    if (reply) return reply;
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
  const body = next ? { parts, footer: history.footer } : resolveLinks(text, parts, plugins, history);
  return (
    <>
      <Sections blocks={body.parts} context={renderer} streaming />
      {body.footer && <Part {...body.footer} renderer={renderer} />}
    </>
  );
}
