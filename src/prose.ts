import type { Emphasis, InlineCode, Link, Paragraph, Root, Strong, TableCell, Text } from "mdast";
import { shift } from "./rows.js";
import type { Plugins } from "./rows.js";

// Escapes and character references can introduce autolink punctuation.
export const gfmSyntax = /[~:@&|\\\[]|www\./i;

// Single-line paragraphs can contain plain text, isolated *words* or
// **phrases**, single-backtick code and simple links. Each token must match at
// the cursor. Any gap sends the entire section through the regular parser.
export const paragraphStart = /^[\p{L}*`\[]/u;
const paragraph = /([^\r\n]+)(?:\r?\n\r?\n|$)/y;
export const simpleLink =
  /\[([\p{L}\p{N}]+(?:[ ./-][\p{L}\p{N}]+)*)\]\(((?:https?:\/\/)?[\w./#?%+=~-]+)\)/uy;
export const tokens =
  /([^\0\\`*_\[<&\r\n]+)|`([^`\0\r\n]+)`(?!`)|(\*\*?)([\p{L}\p{N}]+(?: [\p{L}\p{N}]+)*)\3(?=$|[ \t.,!?:;])/uy;

function range(line: number, offset: number, start: number, end: number) {
  return {
    start: { line, column: start + 1, offset: offset + start },
    end: { line, column: end + 1, offset: offset + end },
  };
}

function inline(
  text: string,
  line: number,
  offset: number,
  column: number,
  positions: boolean,
  gfm: boolean,
) {
  const children: Paragraph["children"] = [];
  let start = 0;
  while (start < text.length) {
    if (text[start] === "[") {
      simpleLink.lastIndex = start;
      const link = simpleLink.exec(text);
      if (!link || text[start - 1] === "!") return;
      const label: Text = { type: "text", value: link[1]! };
      const node: Link = { type: "link", title: null, url: link[2]!, children: [label] };
      if (positions) {
        const left = column + start + 1;
        label.position = range(line, offset, left, left + label.value.length);
        node.position = range(line, offset, column + start, column + simpleLink.lastIndex);
      }
      children.push(node);
      start = simpleLink.lastIndex;
      continue;
    }
    tokens.lastIndex = start;
    const token = tokens.exec(text);
    if (!token) return;
    const next = tokens.lastIndex;
    const [, plain, code, stars, value] = token;
    let node: Text | InlineCode | Strong | Emphasis;
    if (plain) {
      if (gfm && gfmSyntax.test(plain)) return;
      node = { type: "text", value: plain };
    } else if (code) {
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

function paragraphs(source: string, positions: boolean, gfm: boolean): Root | undefined {
  const blocks: Paragraph[] = [];
  let offset = 0;
  let line = 1;
  while (offset < source.length) {
    paragraph.lastIndex = offset;
    const raw = paragraph.exec(source)?.[1];
    if (!raw || !paragraphStart.test(raw)) return;
    // Trailing spaces affect the paragraph position but not its text.
    let end = raw.length;
    while (raw[end - 1] === " " || raw[end - 1] === "\t") end--;
    const text = raw.slice(0, end);
    const children = inline(text, line, offset, 0, positions, gfm);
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
        if (!plugins.length || source.includes("](")) {
          const prose = paragraphs(source, positions, plugins.length > 0);
          if (prose) return prose;
        }
        const read = (text: string) => parse(text, file) as Root;
        return (
          readFence(source, read) ?? readRows(source, read, plugins.length > 0) ?? read(source)
        );
      };
    },
  ];
}

// An indented fence can belong to a list. Leave its opener, one real
// line and the rest of the document to remark. Only restore the skipped
// lines when remark confirms they were inside that exact code block.
function readFence(source: string, parse: (text: string) => Root) {
  if (/[\r\0]/.test(source) || source.startsWith("\ufeff")) return;
  for (const open of source.matchAll(/^( +)(?:```|~~~)[^\n]*/gm)) {
    const margin = open[1]!;
    const start = open.index + open[0].length + 1;
    const stopBacktick = source.indexOf("```", start);
    const stopTilde = source.indexOf("~~~", start);
    const stopAt = Math.min(
      stopBacktick < 0 ? source.length : stopBacktick,
      stopTilde < 0 ? source.length : stopTilde,
    );
    let lineCount = 0;
    let lines = 0;
    let end = start;
    for (let i = start; i < stopAt; ) {
      const next = source.indexOf("\n", i);
      const lineEnd = next < 0 ? source.length : next;
      if (lineEnd > stopAt) break;
      if (lineEnd > i && !source.startsWith(margin, i)) break;
      if (lineEnd - i > margin.length) {
        lines = lineCount;
        end = i;
      }
      if (next < 0) break;
      lineCount++;
      i = next + 1;
    }
    // Limit the cost of a second parse if this was an ambiguous opener.
    if (end - start < source.length / 2) continue;
    const tree = parse(source.slice(0, start) + source.slice(end));
    const coversStart = (node: Root["children"][number]) => node.position!.end.offset! > start;
    let block = tree.children.find(coversStart);
    while (block?.type === "list" || block?.type === "listItem")
      block = block.children.find(coversStart);
    if (block?.type !== "code" || block.position?.start.offset !== open.index + margin.length) return;
    const chunk = source.slice(start, end);
    const prefix = (chunk.startsWith(margin) ? chunk.slice(margin.length) : chunk).replaceAll(
      "\n" + margin,
      "\n",
    );
    block.value = prefix + block.value;
    shift(tree, end - start, lines, start);
    return tree;
  }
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
  if (/\r|\n\n/.test(tail) || (gfm && /\[[ xX]\]\s/.test(tail))) return;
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
      if (!paragraphStart.test(value) || /[ \t]$/.test(value)) return;
      const children = inline(value, line, offset, marker.length, true, gfm);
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
        const children = inline(value, line, offset, left + 2, true, gfm);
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
