"use client";

import { Fragment, memo } from "react";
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
 * Declare once at module scope. Blocks have positional identity within a message.
 */
export function createBlockRenderer<T, C>(
  render: (block: T, context: C, stable: boolean) => ReactNode,
) {
  const Group = memo(
    function Group({ blocks, context, streaming }: Blocks<T, C>) {
      return blocks.map((block, index) => (
        <Fragment key={index}>
          {render(block, context, !streaming || index < blocks.length - 1)}
        </Fragment>
      ));
    },
    (a, b) =>
      a.streaming === b.streaming &&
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
        />,
      );
    }
    return groups;
  };
}
