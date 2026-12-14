"use client";

import { memo } from "react";
import type { ReactNode } from "react";

export interface Blocks<T, C> {
  readonly blocks: readonly T[];
  readonly context: C;
  readonly streaming: boolean;
}

// Small groups keep a growing tail cheap without retaining previous full snapshots.
export const groupSize = 16;

export function createGroups<T, C>(
  render: (props: Blocks<T, C> & { continued: boolean }) => ReactNode,
  lines = false,
) {
  const Group = memo(
    render,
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
          continued={lines && end < blocks.length}
        />,
      );
    }
    return groups;
  };
}
