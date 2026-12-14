import type { Emphasis, InlineCode, Paragraph, Root, Strong, TableCell, Text } from "mdast";
import type { Plugins } from "./rows.js";

// Single-line paragraphs can contain plain text, isolated *words* or
// **phrases**, and single-backtick code. Sticky expressions must match at
// the cursor. Any gap sends the entire section through the regular parser.
const paragraph = /([^\r\n]+)(?:\r?\n\r?\n|$)/y;
const tokens =
  /([^\0\\`*_\[<&\r\n]+)|`([^`\0\r\n]+)`(?!`)|(\*\*?)([\p{L}\p{N}]+(?: [\p{L}\p{N}]+)*)\3(?=$|[ \t.,!?:;])/uy;

function range(line: number, offset: number, start: number, end: number) {
  return {
    start: { line, column: start + 1, offset: offset + start },
    end: { line, column: end + 1, offset: offset + end },
  };
}

function inline(text: string, line: number, offset: number, column: number, positions: boolean) {
  const children: Paragraph["children"] = [];
  let start = 0;
  while (start < text.length) {
    tokens.lastIndex = start;
    const token = tokens.exec(text);
    if (!token) return;
    const next = tokens.lastIndex;
    const [, plain, code, stars, value] = token;
    let node: Text | InlineCode | Strong | Emphasis;
    if (plain) node = { type: "text", value: plain };
    else if (code) {
      if (code.startsWith(" ") || code.endsWith(" ")) return;
      node = { type: "inlineCode", value: code };
    } else {
      if (start && !/[ \t]/.test(text[start - 1]!)) return;
      const word: Text = { type: "text", value: value! };
      const width = stars!.length;
      if (positions)
        word.position = range(line, offset, column + start + width, column + next - width);
      node = { type: width === 1 ? "emphasis" : "strong", children: [word] };
    }
    if (positions) node.position = range(line, offset, column + start, column + next);
    children.push(node);
    start = next;
  }
  return children;
}

function paragraphs(source: string, positions: boolean): Root | undefined {
  const blocks: Paragraph[] = [];
  let offset = 0;
  let line = 1;
  while (offset < source.length) {
    paragraph.lastIndex = offset;
    const raw = paragraph.exec(source)?.[1];
    if (!raw || !/^[\p{L}*]/u.test(raw)) return;
    // Trailing spaces affect the paragraph position but not its text.
    let end = raw.length;
    while (raw[end - 1] === " " || raw[end - 1] === "\t") end--;
    const text = raw.slice(0, end);
    const children = inline(text, line, offset, 0, positions);
    if (!children) return;
    const block: Paragraph = { type: "paragraph", children };
    if (positions) block.position = range(line, offset, 0, raw.length);
    blocks.push(block);
    offset = paragraph.lastIndex;
    line += 2;
  }
  return { type: "root", children: blocks };
}

export function documentParser(positions: boolean, plugins: Plugins = []): Plugins {
  return [
    ...plugins,
    function () {
      const parse = this.parser!;
      this.parser = (source, file) => {
        if (!plugins.length) {
          const prose = paragraphs(source, positions);
          if (prose) return prose;
        }
        const read = (text: string) => parse(text, file) as Root;
        return readRows(source, read, plugins.length > 0) ?? read(source);
      };
    },
  ];
}

// Parse through the second list item or table delimiter with remark first.
// It decides whether this is a top-level block and how columns align.
const rowRun = /^([-+*] |\|)[^\r\n]+\n\1[^\r\n]+\n(?=\1)/m;

function readRows(source: string, parse: (text: string) => Root, gfm: boolean) {
  const run = rowRun.exec(source);
  if (!run || source.includes("\ufeff") || source.includes("]:")) return;
  const marker = run[1]!;
  let offset = run.index + run[0].length;
  const tail = source.slice(offset);
  if (/[\r\[\\<&_]|\n\n/.test(tail) || (gfm && /[~:@]|www\./i.test(tail))) return;
  const tree = parse(source.slice(0, offset));
  const block = tree.children.at(-1);
  if (
    (block?.type !== "list" && block?.type !== "table") ||
    block.position?.start.offset !== run.index ||
    block.position.end.offset !== offset - 1
  )
    return;

  let line = block.position.end.line;
  while (offset < source.length) {
    const end = source.indexOf("\n", offset);
    const row = source.slice(offset, end < 0 ? undefined : end);
    if (!row.startsWith(marker)) return;
    line++;
    const position = range(line, offset, 0, row.length);
    if (block.type === "list") {
      const value = row.slice(marker.length);
      if (!/^[\p{L}*]/u.test(value) || /[ \t]$/.test(value)) return;
      const children = inline(value, line, offset, marker.length, true);
      if (!children) return;
      const item: Paragraph = {
        type: "paragraph",
        children,
        position: range(line, offset, marker.length, row.length),
      };
      block.children.push({
        type: "listItem",
        spread: false,
        checked: null,
        position,
        children: [item],
      });
    } else {
      // For "| x | y |" each cell owns its opening pipe. Only the
      // last one owns a closing pipe. Escaped pipes use the full parser.
      if (row === "|" || !row.endsWith("|")) return;
      const cells: TableCell[] = [];
      let left = 0;
      while (left < row.length - 1) {
        const right = row.indexOf("|", left + 1);
        if (row[left + 1] !== " " || row[right - 1] !== " ") return;
        const value = row.slice(left + 2, right - 1);
        if (!value || /^[ \t]|[ \t]$/.test(value)) return;
        const children = inline(value, line, offset, left + 2, true);
        if (!children) return;
        const end = right === row.length - 1 ? row.length : right;
        cells.push({ type: "tableCell", children, position: range(line, offset, left, end) });
        left = right;
      }
      block.children.push({ type: "tableRow", children: cells, position });
    }
    block.position.end = position.end;
    offset += row.length + 1;
  }
  return tree;
}
