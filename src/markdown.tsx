"use client";

import type { Nodes, Root } from "hast";
import { memo, useState } from "react";
import Markdown from "react-markdown";
import type { Options } from "react-markdown";

export type GalleyProps = Omit<Options, "children"> & {
  streaming?: boolean | undefined;
} & ({ content: string; children?: never } | { children: string; content?: never });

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
  return (
    <>
      {offset > 0 && "\n"}
      <Markdown
        components={components}
        rehypePlugins={components && offset ? [positions(offset, lines)] : undefined}
      >
        {text}
      </Markdown>
    </>
  );
});

/** Pass the complete Markdown source on each update. Use one React key per reply. */
export function Galley({ content, children, streaming, components, ...options }: GalleyProps) {
  const text = content ?? children;
  // Parse existing history together. Keep that boundary at completion so a
  // live selection or focused link doesn't move to a new React subtree.
  const [firstCut] = useState(() => (streaming ? text.lastIndexOf("\n\n") : text.length));

  // Plugins, filters and URL transforms can depend on the entire document.
  if (Object.keys(options).length) {
    return <Markdown components={components} {...options}>{text}</Markdown>;
  }

  const parts = [];
  let offset = 0;
  let startLine = 0;
  // Sticky matching stops at the first ambiguous block. Detach only
  // simple single-line prose. Keep every possible reference with its definition.
  const paragraph = /(?:\p{L}|#|\*\*|_)[^\r\n\[]*\n\n(?=[^\s\[])/uy;
  for (let lines = 2; text.length > firstCut && paragraph.test(text); lines += 2) {
    const end = paragraph.lastIndex - 2;
    if (end < firstCut) continue;
    parts.push(
      <Part
        key={parts.length}
        text={text.slice(offset, end)}
        offset={offset}
        lines={startLine}
        components={components}
      />,
    );
    offset = paragraph.lastIndex;
    startLine = lines;
  }
  parts.push(
    <Part
      key={parts.length}
      text={text.slice(offset)}
      offset={offset}
      lines={startLine}
      components={components}
    />,
  );
  return <>{parts}</>;
}
