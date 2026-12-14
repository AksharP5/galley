"use client";

import { Fragment, useState } from "react";
import type { ReactNode } from "react";
import { createGroups, groupSize } from "./groups.js";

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
  return createGroups<T, C>(
    function Group({ blocks, context, streaming, continued }) {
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
    layout === "lines",
  );
}
