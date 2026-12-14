import type { Emphasis, InlineCode, Paragraph, Root, Strong, Text } from "mdast";
import type { Plugins } from "./rows.js";

// Single-line paragraphs can contain plain text, isolated *words* or
// **phrases**, and single-backtick code. Sticky expressions must match at
// the cursor. Any gap sends the entire section through the regular parser.
const paragraph = /([^\r\n]+)(?:\r?\n\r?\n|$)/y;
const tokens =
  /([^\0\\`*_\[<&\r\n]+)|`([^`\0\r\n]+)`(?!`)|(\*\*?)([\p{L}\p{N}]+(?: [\p{L}\p{N}]+)*)\3(?=$|[ \t.,!?:;])/uy;

function paragraphs(source: string, positions: boolean): Root | undefined {
  const blocks: Paragraph[] = [];
  let offset = 0;
  let line = 1;
  function point(column: number) {
    return { line, column: column + 1, offset: offset + column };
  }
  function range(start: number, end: number) {
    return { start: point(start), end: point(end) };
  }
  while (offset < source.length) {
    paragraph.lastIndex = offset;
    const raw = paragraph.exec(source)?.[1];
    if (!raw || !/^[\p{L}*]/u.test(raw)) return;
    // Trailing spaces affect the paragraph position but not its text.
    let end = raw.length;
    while (raw[end - 1] === " " || raw[end - 1] === "\t") end--;
    const text = raw.slice(0, end);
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
        if (positions) word.position = range(start + width, next - width);
        node = { type: width === 1 ? "emphasis" : "strong", children: [word] };
      }
      if (positions) node.position = range(start, next);
      children.push(node);
      start = next;
    }
    const block: Paragraph = { type: "paragraph", children };
    if (positions) block.position = range(0, raw.length);
    blocks.push(block);
    offset = paragraph.lastIndex;
    line += 2;
  }
  return { type: "root", children: blocks };
}

export function proseParser(positions: boolean): Plugins {
  return [
    function () {
      const parse = this.parser!;
      this.parser = (source, file) => paragraphs(source, positions) ?? parse(source, file);
    },
  ];
}
