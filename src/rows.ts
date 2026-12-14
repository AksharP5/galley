import type { Element, Nodes, Root } from "hast";
import type { Nodes as MarkdownNodes, Root as MarkdownRoot } from "mdast";
import { cloneElement, isValidElement } from "react";
import type { PropsWithChildren, ReactElement, ReactNode } from "react";
import type { ExtraProps, Options } from "react-markdown";

export type Plugins = NonNullable<Options["remarkPlugins"]>;

// Custom renderers read node.position in coordinates of the entire reply.
export function shift(node: Nodes | MarkdownNodes, offset: number, lines: number, from = 0) {
  if (node.position) {
    for (const point of [node.position.start, node.position.end]) {
      if (from && (point.offset ?? 0) < from) continue;
      point.line += lines;
      if (point.offset !== undefined) point.offset += offset;
    }
  }
  if ("children" in node) for (const child of node.children) shift(child, offset, lines, from);
}

interface Group {
  block: Element;
  rows: Element;
  previous: ReactNode[] | undefined;
  children?: ReactNode[];
}

interface RowNode extends Element {
  group: Group | undefined;
}

// Put a React boundary around each top-level list and table from its first
// render. Leave nested elements intact for hosts that inspect children or refs.
export function wrapRows(root: Root, group?: Group) {
  for (let i = 0; i < root.children.length; i++) {
    const child = root.children[i]!;
    if (child.type !== "element") continue;
    const tag = child.tagName;
    if (tag !== "ol" && tag !== "ul" && tag !== "table") continue;
    const wrapper: RowNode = {
      type: "element",
      tagName: "galley-" + tag,
      properties: {},
      children: [child],
      group: i === root.children.length - 1 ? group : undefined,
    };
    root.children[i] = wrapper;
  }
}

type RowProps = PropsWithChildren<ExtraProps>;

function replace(element: ReactElement<RowProps>, node: Element, children: ReactNode) {
  return cloneElement(element, element.props.node ? { node } : {}, children);
}

function join(group: Group, element: ReactElement<RowProps>) {
  const { children } = element.props;
  const next: ReactNode[] = Array.isArray(children) ? children : [children];
  if (!group.previous) {
    group.children = next;
    return element;
  }
  // React Markdown strips whitespace in tables. Lists retain a newline
  // before and after the last item. Restore the original sibling keys.
  const table = group.block.tagName === "table";
  const rows = group.previous.slice(0, table ? -1 : -3);
  for (const child of next) {
    const key = table ? "tr-" + rows.length : "li-" + (rows.length >> 1);
    rows.push(isValidElement(child) ? cloneElement(child, { key }) : child);
  }
  group.children = rows;
  return replace(element, group.rows, rows.length === 1 ? rows[0] : rows);
}

// React Markdown has already applied the host's URL rules and overrides to
// the new rows. Give the host both the complete children and the complete tree.
export function RowContainer({ node, children }: PropsWithChildren<{ node: RowNode }>) {
  const { group } = node;
  if (!group || !isValidElement<RowProps>(children)) return children;
  if (group.rows === group.block) return join(group, children);
  const table = children.props.children;
  if (!Array.isArray(table)) return children;
  const [header, body] = table;
  if (!isValidElement<RowProps>(body)) return children;
  const rows = join(group, body);
  return rows === body ? children : replace(children, group.block, [header, rows]);
}

interface Saved {
  prefix: string;
  header: string;
  offset: number;
  lines: number;
  partOffset: number;
  partLines: number;
  before: Root["children"];
  group: Group;
}

function prepend(head: Group, block: Element, rows: Element) {
  block.position!.start = head.block.position!.start;
  rows.position!.start = head.rows.position!.start;
  const tail = { ...rows };
  const prefix = head.rows.children.slice(0, -3);
  rows.children = prefix.concat(tail.children);
  if (rows !== block) {
    // The new table was parsed with a copy of the header. Keep the original's positions.
    block.children = head.block.children.map((child) => (child === head.rows ? rows : child));
    return { ...block, children: block.children.map((child) => (child === rows ? tail : child)) };
  }
  const { start, className } = head.block.properties;
  if (start === undefined) delete block.properties.start;
  else block.properties.start = start;
  if (className && prefix.some((child) => child.type === "element" && child.properties.className))
    block.properties.className = className;
  return tail;
}

const marker = /^(?:[-+*]|\d{1,9}[.)])[ \t]/m;

// Keep only the active list or table. Reparse its last line because the next
// token can change the item, end the block or turn a tight list into a loose one.
export function createRowParser(gfm: Plugins, standard: Plugins) {
  const plugins = gfm.length ? gfm : standard;
  let saved: Saved | undefined;
  return function parseRows(
    text: string | undefined,
    partOffset: number,
    partLines: number,
  ): Options | undefined {
    // The parser strips a leading BOM. Replaying a header that starts with one
    // would move source positions, even if the BOM was inside the reply.
    if (
      !text?.includes("\n") ||
      text.includes("]:") ||
      text.includes("\ufeff") ||
      !(marker.test(text) || (gfm.length && text.includes("|")))
    ) {
      saved = undefined;
      return;
    }
    let attach: ((root: Root) => Group | undefined) | undefined;
    const reuse: Plugins[number] = function () {
      const parse = this.parser!;
      this.parser = (value, file) => {
        const head =
          saved?.group.children &&
          partOffset === saved.partOffset &&
          partLines === saved.partLines &&
          value.slice(0, saved.prefix.length) === saved.prefix
            ? saved
            : undefined;
        saved = undefined;
        attach = undefined;
        const input = head ? head.header + value.slice(head.offset) : value;
        const tree = parse(input, file) as MarkdownRoot;
        const block = tree.children.at(-1);
        if (
          (block?.type !== "list" && block?.type !== "table") ||
          !block.position ||
          (block.type === "list" && block.spread) ||
          ((!head || block.type === "table") && block.children.length < 2) ||
          (head && (tree.children.length !== 1 || (block.type === "table") !== !!head.header)) ||
          block.children.some(
            ({ position }) =>
              position?.start.column !== 1 || position.start.line !== position.end.line,
          )
        )
          return head ? parse(value, file) : tree;

        const start = block.children.at(-1)!.position!.start;
        const bullet = block.type === "list" ? marker.exec(input.slice(start.offset)) : undefined;
        const header =
          block.type === "table"
            ? input.slice(block.position.start.offset, block.children[1]!.position!.start.offset)
            : "";
        const delta = head ? head.offset - head.header.length : 0;
        const offset = start.offset! + delta;
        attach = (root) => {
          const current = root.children.at(-1);
          if (current?.type !== "element") return;
          const rows = header
            ? current.children.find((el) => el.type === "element" && el.tagName === "tbody")
            : current;
          if (rows?.type !== "element") return;

          let visible = current;
          if (head) {
            shift(current, delta, head.lines);
            visible = prepend(head.group, current, rows);
            root.children = head.before.concat(visible);
          }
          const group = { block: current, rows, previous: head?.group.children };
          if (!header && bullet?.index !== 0) return group;
          saved = {
            partOffset,
            partLines,
            header,
            offset,
            group,
            prefix: value.slice(0, offset + (bullet?.[0].length ?? 0)),
            lines: start.line - (header ? 3 : 1) + (head?.lines ?? 0),
            before: root.children.slice(0, -1),
          };
          return group;
        };
        return tree;
      };
    };
    return {
      children: text,
      remarkPlugins: [...plugins, reuse],
      rehypePlugins: [
        () => (root: Root) => {
          if (partOffset) shift(root, partOffset, partLines);
          wrapRows(root, attach?.(root));
          attach = undefined;
        },
      ],
    };
  };
}
