"use client";

import { Fragment, memo, useState } from "react";
import type { ReactNode } from "react";

interface Blocks<T, C> {
  readonly blocks: readonly T[];
  readonly context: C;
  readonly streaming: boolean;
}

// Small groups keep a growing tail cheap without retaining previous full snapshots.
const groupSize = 16;

/**
 * The host decides where blocks end. Pass one block when syntax spans the document.
 * "batch" lets full groups of settled blocks share a web entrance transition.
 * For "lines", import the stylesheet and render one inline element per line
 * in pre > code. Pass the lines without separators, including a final empty
 * line if the original text ended with a newline.
 * Declare once at module scope. Blocks have positional identity within a message.
 */
export function createBlockRenderer<T, C>(
  render: (block: T, context: C, stable: boolean) => ReactNode,
  layout: "blocks" | "lines" | "batch" = "blocks",
) {
  const Group = memo(
    function Group({
      blocks,
      context,
      streaming,
      continued,
    }: Blocks<T, C> & { continued: boolean }) {
      // Wrapping an existing group as it fills would remount children and clear selection.
      const [batch] = useState(layout === "batch" && !streaming && blocks.length === groupSize);
      const children = blocks.map((block, index) => (
        <Fragment key={index}>
          {render(block, context, !streaming || index < blocks.length - 1)}
          {layout === "lines" && (continued || index < blocks.length - 1) && "\n"}
        </Fragment>
      ));
      if (batch) return <div data-galley-batch="">{children}</div>;
      return layout === "lines" ? <span data-galley-lines="">{children}</span> : children;
    },
    (a, b) =>
      a.streaming === b.streaming &&
      a.continued === b.continued &&
      Object.is(a.context, b.context) &&
      a.blocks.length === b.blocks.length &&
      a.blocks.every((value, i) => Object.is(value, b.blocks[i])),
  );

  return function BlockRenderer({ blocks, context, streaming }: Blocks<T, C>) {
    const groups = [];
    for (let start = 0; start < blocks.length; start += groupSize) {
      const end = start + groupSize;
      groups.push(
        <Group
          key={start}
          blocks={blocks.length <= groupSize ? blocks : blocks.slice(start, end)}
          context={context}
          streaming={streaming && end >= blocks.length}
          continued={layout === "lines" && end < blocks.length}
        />,
      );
    }
    return groups;
  };
}
