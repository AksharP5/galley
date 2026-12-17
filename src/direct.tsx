"use client";

import type { Element, ElementContent, Properties, Text } from "hast";
import { createElement } from "react";
import type { ReactElement, ReactNode } from "react";
import { defaultUrlTransform } from "react-markdown";
import type { Components, UrlTransform } from "react-markdown";
import { CodeBlock, Paragraph } from "./elements.js";
import { gfmSyntax, paragraphStart, simpleLink, tokens } from "./prose.js";
import { RowContainer } from "./rows.js";

export interface DirectOptions {
  readonly gfm: boolean;
  readonly live: boolean;
  readonly components: Components | null | undefined;
  readonly urlTransform: UrlTransform | null | undefined;
  readonly allowed: ReadonlySet<string> | undefined;
  readonly disallowed: ReadonlySet<string> | undefined;
  readonly unwrapDisallowed: boolean;
  readonly definitions?: ReadonlyMap<string, string> | undefined;
}

export interface DirectRowCache {
  kind: "list" | "table";
  partOffset: number;
  partLines: number;
  components: Components | null | undefined;
  urlTransform: UrlTransform | null | undefined;
  prefix: string;
  rowStart: number;
  lineNum: number;
  elements: ReactNode[];
  hastNodes: ElementContent[] | undefined;
  // List fields
  marker?: string;
  // Table fields
  align?: ReadonlyArray<"left" | "right" | "center" | null> | undefined;
  headerEndOffset?: number | undefined;
  theadEl?: ReactElement | undefined;
  theadNode?: Element | undefined;
  tbodyStartLine?: number | undefined;
  tbodyStartOffset?: number | undefined;
}

export interface SimpleDefinition {
  readonly id: string;
  readonly url: string;
  readonly source: string;
  readonly lines: number;
}

const emptyRowNode = {
  type: "element" as const,
  tagName: "galley-row",
  properties: {},
  children: [],
  group: undefined,
};

const fenceOpen = /^(`{3,}(?![^`\n]*`)|~{3,})/;
const simpleInfo = /^[ \t]*(?:([A-Za-z0-9_+-]+)[ \t]*)?$/;
const simpleDef = /^\[([\w.-]+)\]:[ \t]+((?:https?:\/\/)?[\w./#?%+=~-]+)[ \t]*$/;
const refLink =
  /\[([\p{L}\p{N}]+(?:[ ./-][\p{L}\p{N}]+)*)\]\[([\w.-]+)\]|\[([\w.-]+)\](?![(\[:])/uy;
const paragraph = /([^\r\n]+)(?:\r?\n\r?\n|\r?\n?$)/y;
const delimCell = /^(:?)-+(:?)$/;
const newlineText: Text = { type: "text", value: "\n" };

function pos(line: number, lineOffset: number, start: number, end: number) {
  return {
    start: { line, column: start + 1, offset: lineOffset + start },
    end: { line, column: end + 1, offset: lineOffset + end },
  };
}

function isCustom(components: Components | null | undefined, tag: keyof Components) {
  const value = components?.[tag];
  return value !== undefined && typeof value !== "string";
}

function allowedTag(opts: DirectOptions, tag: string) {
  if (opts.allowed) return opts.allowed.has(tag);
  if (opts.disallowed) return !opts.disallowed.has(tag);
  return true;
}

function renderEl(
  tag: keyof Components,
  key: string,
  props: Record<string, unknown>,
  children: ReactNode,
  node: Element | undefined,
  opts: DirectOptions,
): ReactNode {
  if (!allowedTag(opts, tag)) return opts.unwrapDisallowed ? children : null;
  const override = opts.components?.[tag];
  if (override !== undefined) {
    if (typeof override === "string") return createElement(override, { ...props, key }, children);
    return createElement(override as React.ComponentType<Record<string, unknown>>, { ...props, key, node }, children);
  }
  return createElement(tag, { ...props, key }, children);
}

/** Find a closing fence at column 0..3 using indexOf instead of scanning every line. */
export function findClosingFence(body: string, marker: string) {
  let search = 0;
  while (search < body.length) {
    const hit = body.indexOf(marker, search);
    if (hit < 0) return;
    const lineStart = hit === 0 ? 0 : body.lastIndexOf("\n", hit - 1) + 1;
    const indent = hit - lineStart;
    if (indent <= 3) {
      let validIndent = true;
      for (let i = lineStart; i < hit; i++) {
        if (body[i] !== " ") {
          validIndent = false;
          break;
        }
      }
      if (validIndent) {
        let i = hit + marker.length;
        const ch = marker[0]!;
        while (i < body.length && body[i] === ch) i++;
        while (i < body.length && (body[i] === " " || body[i] === "\t")) i++;
        if (i === body.length || body[i] === "\n" || (body[i] === "\r" && body[i + 1] === "\n")) {
          // Include the preceding newline in the match span to match closingFence semantics.
          const start =
            lineStart === 0
              ? 0
              : lineStart >= 2 && body[lineStart - 2] === "\r"
                ? lineStart - 2
                : lineStart - 1;
          return { index: start, end: i };
        }
      }
    }
    const nextLine = body.indexOf("\n", hit);
    if (nextLine < 0) return;
    search = nextLine + 1;
  }
}

/** Extract leading simple `[id]: /url` definitions if the entire prefix is simple. */
export function extractSimpleDefs(text: string): {
  readonly defs: Map<string, string>;
  readonly entries: SimpleDefinition[];
  readonly bodyOffset: number;
  readonly bodyLines: number;
} | undefined {
  if (!text.startsWith("[")) return;
  const defs = new Map<string, string>();
  const entries: SimpleDefinition[] = [];
  let offset = 0;
  let lines = 0;
  let sawBlank = false;
  while (offset < text.length) {
    const end = text.indexOf("\n", offset);
    const lineEnd = end < 0 ? text.length : text[end - 1] === "\r" ? end - 1 : end;
    const line = text.slice(offset, lineEnd);
    if (line.includes("\r")) return;
    if (!line) {
      sawBlank = true;
      if (end < 0) {
        offset = text.length;
        break;
      }
      offset = end + 1;
      lines++;
      continue;
    }
    const match = simpleDef.exec(line);
    if (!match) {
      // A line directly after a definition could be its title. Require a blank separator.
      if (!sawBlank || !entries.length) return;
      return { defs, entries, bodyOffset: offset, bodyLines: lines };
    }
    sawBlank = false;
    const id = match[1]!.toLowerCase();
    const url = match[2]!;
    if (!defs.has(id)) defs.set(id, url);
    entries.push({ id, url, source: line + "\n", lines: 1 });
    if (end < 0) {
      offset = text.length;
      break;
    }
    offset = end + 1;
    lines++;
  }
  if (!entries.length) return;
  return { defs, entries, bodyOffset: offset, bodyLines: lines };
}

function renderInline(
  text: string,
  line: number,
  lineOffset: number,
  column: number,
  needParentNodes: boolean,
  opts: DirectOptions,
): { children: ReactNode; nodes: ElementContent[] | undefined } | undefined {
  // Fast path for a plain text run with no special punctuation.
  tokens.lastIndex = 0;
  const first = tokens.exec(text);
  if (first && tokens.lastIndex === text.length && first[1]) {
    const plain = first[1];
    if (opts.gfm && gfmSyntax.test(plain)) return;
    return {
      children: plain,
      nodes: needParentNodes
        ? [{ type: "text", value: plain, position: pos(line, lineOffset, column, column + text.length) }]
        : undefined,
    };
  }

  const parts: ReactNode[] = [];
  const nodes: ElementContent[] | undefined = needParentNodes ? [] : undefined;
  const transform = opts.urlTransform ?? defaultUrlTransform;
  const customTransform = Boolean(opts.urlTransform);
  const customA = isCustom(opts.components, "a");
  const customCode = isCustom(opts.components, "code");
  const customEm = isCustom(opts.components, "em");
  const customStrong = isCustom(opts.components, "strong");
  let aCount = 0;
  let codeCount = 0;
  let emCount = 0;
  let strongCount = 0;
  let start = 0;

  while (start < text.length) {
    if (text[start] === "[") {
      if (text[start - 1] === "!") return;
      let label: string;
      let rawUrl: string;
      let next: number;
      simpleLink.lastIndex = start;
      const link = simpleLink.exec(text);
      if (link) {
        label = link[1]!;
        rawUrl = link[2]!;
        next = simpleLink.lastIndex;
      } else if (opts.definitions) {
        refLink.lastIndex = start;
        const ref = refLink.exec(text);
        if (!ref) return;
        const id = (ref[2] ?? ref[3]!).toLowerCase();
        const found = opts.definitions.get(id);
        if (found === undefined) return;
        label = ref[1] ?? ref[3]!;
        rawUrl = found;
        next = refLink.lastIndex;
      } else {
        return;
      }

      const needNode = needParentNodes || customA || customTransform;
      const aNode: Element | undefined = needNode
        ? {
            type: "element",
            tagName: "a",
            properties: { href: rawUrl },
            children: [
              {
                type: "text",
                value: label,
                position: pos(line, lineOffset, column + start + 1, column + start + 1 + label.length),
              },
            ],
            position: pos(line, lineOffset, column + start, column + next),
          }
        : undefined;
      const href = aNode ? transform(rawUrl, "href", aNode) : transform(rawUrl, "href", emptyRowNode);
      if (aNode) aNode.properties.href = href ?? undefined;
      const props: Record<string, unknown> = href != null ? { href } : {};
      const el = renderEl("a", "a-" + aCount++, props, label, aNode, opts);
      if (el !== null) parts.push(el);
      if (nodes && aNode && allowedTag(opts, "a")) nodes.push(aNode);
      else if (nodes && aNode && opts.unwrapDisallowed) nodes.push(...aNode.children);
      start = next;
      continue;
    }

    tokens.lastIndex = start;
    const token = tokens.exec(text);
    if (!token) return;
    const next = tokens.lastIndex;
    const [, plain, code, stars, value] = token;
    if (plain) {
      if (opts.gfm && gfmSyntax.test(plain)) return;
      parts.push(plain);
      if (nodes) {
        nodes.push({
          type: "text",
          value: plain,
          position: pos(line, lineOffset, column + start, column + next),
        });
      }
    } else if (code) {
      if (code.startsWith(" ") || code.endsWith(" ")) return;
      const needNode = needParentNodes || customCode;
      const range = needNode ? pos(line, lineOffset, column + start, column + next) : undefined;
      const cNode: Element | undefined = needNode
        ? {
            type: "element",
            tagName: "code",
            properties: {},
            children: [{ type: "text", value: code, position: range }],
            position: range,
          }
        : undefined;
      const el = renderEl("code", "code-" + codeCount++, {}, code, cNode, opts);
      if (el !== null) parts.push(el);
      if (nodes && cNode && allowedTag(opts, "code")) nodes.push(cNode);
      else if (nodes && cNode && opts.unwrapDisallowed) nodes.push(...cNode.children);
    } else {
      if (start && !/[ \t]/.test(text[start - 1]!)) return;
      const width = stars!.length;
      const tag = width === 1 ? "em" : "strong";
      const needNode = needParentNodes || (width === 1 ? customEm : customStrong);
      const eNode: Element | undefined = needNode
        ? {
            type: "element",
            tagName: tag,
            properties: {},
            children: [
              {
                type: "text",
                value: value!,
                position: pos(line, lineOffset, column + start + width, column + next - width),
              },
            ],
            position: pos(line, lineOffset, column + start, column + next),
          }
        : undefined;
      const key = (width === 1 ? "em-" + emCount++ : "strong-" + strongCount++);
      const el = renderEl(tag, key, {}, value!, eNode, opts);
      if (el !== null) parts.push(el);
      if (nodes && eNode && allowedTag(opts, tag)) nodes.push(eNode);
      else if (nodes && eNode && opts.unwrapDisallowed) nodes.push(...eNode.children);
    }
    start = next;
  }

  return {
    children: parts.length === 1 ? parts[0] : parts,
    nodes,
  };
}

function renderParagraphs(
  text: string,
  baseOffset: number,
  baseLines: number,
  opts: DirectOptions,
): ReactNode | undefined {
  let offset = 0;
  let line = baseLines + 1;
  let activeOpts = opts;
  if (text.startsWith("[") && text.includes("]:")) {
    const extracted = extractSimpleDefs(text);
    if (!extracted) return;
    offset = extracted.bodyOffset;
    line = baseLines + extracted.bodyLines + 1;
    activeOpts = { ...opts, definitions: extracted.defs };
    if (offset >= text.length) return null;
  }

  const customP = isCustom(activeOpts.components, "p");
  if (!allowedTag(activeOpts, "p")) return;
  const nativeLiveP = activeOpts.live && !activeOpts.components?.p;
  const pTagKey = nativeLiveP ? "galley-p-" : "p-";
  const children: ReactNode[] = [];
  let pCount = 0;

  while (offset < text.length) {
    paragraph.lastIndex = offset;
    const raw = paragraph.exec(text)?.[1];
    if (!raw || !paragraphStart.test(raw)) return;
    let end = raw.length;
    while (raw[end - 1] === " " || raw[end - 1] === "\t") end--;
    const value = raw.slice(0, end);
    const rendered = renderInline(value, line, baseOffset + offset, 0, customP, activeOpts);
    if (!rendered) return;
    if (children.length) children.push("\n");

    if (nativeLiveP) {
      children.push(createElement(Paragraph, { key: pTagKey + pCount++ }, rendered.children));
    } else {
      const pNode: Element | undefined = customP
        ? {
            type: "element",
            tagName: "p",
            properties: {},
            children: rendered.nodes!,
            position: pos(line, baseOffset + offset, 0, raw.length),
          }
        : undefined;
      children.push(renderEl("p", pTagKey + pCount++, {}, rendered.children, pNode, activeOpts));
    }
    offset = paragraph.lastIndex;
    line += 2;
  }

  return children.length === 1 ? children[0] : children;
}

function renderCode(
  text: string,
  baseOffset: number,
  baseLines: number,
  opts: DirectOptions,
): ReactNode | undefined {
  const marker = fenceOpen.exec(text)?.[1];
  if (!marker) return;
  const first = text.indexOf("\n");
  if (first < 0 || /\0|\r(?!\n)/.test(text)) return;
  const headerEnd = text[first - 1] === "\r" ? first - 1 : first;
  const info = text.slice(marker.length, headerEnd);
  const infoMatch = simpleInfo.exec(info);
  if (!infoMatch) return;
  const lang = infoMatch[1];

  if (!allowedTag(opts, "pre") || !allowedTag(opts, "code")) return;

  const bodyStart = first + 1;
  const body = text.slice(bodyStart);
  const close = findClosingFence(body, marker);
  const end = close ? bodyStart + close.end : text.length;
  if (end < text.length && /[^\r\n]/.test(text.slice(end))) return;
  const value = close
    ? body.slice(0, close.index)
    : body.slice(0, body.endsWith("\r\n") ? -2 : body.endsWith("\n") ? -1 : undefined);
  const rendered = value ? value + "\n" : "";

  const customPre = isCustom(opts.components, "pre");
  const customCode = isCustom(opts.components, "code");
  const nativeLivePre = opts.live && !opts.components?.pre && !opts.components?.code;

  let codeNode: Element | undefined;
  let preNode: Element | undefined;
  if (customPre || customCode) {
    let endLine = baseLines + 1;
    for (let i = text.indexOf("\n"); i >= 0 && i < end; i = text.indexOf("\n", i + 1)) endLine++;
    const range = {
      start: { line: baseLines + 1, column: 1, offset: baseOffset },
      end: {
        line: endLine,
        column: end - text.lastIndexOf("\n", end - 1),
        offset: baseOffset + end,
      },
    };
    const properties: Properties = lang ? { className: ["language-" + lang] } : {};
    codeNode = {
      type: "element",
      tagName: "code",
      properties,
      children: [{ type: "text", value: rendered }],
      position: range,
    };
    if (customPre) {
      preNode = {
        type: "element",
        tagName: "pre",
        properties: {},
        children: [codeNode],
        position: range,
      };
    }
  }

  const codeProps: Record<string, unknown> = lang ? { className: "language-" + lang } : {};
  const codeEl = renderEl("code", "code-0", codeProps, rendered, codeNode, opts);
  if (nativeLivePre) {
    return createElement(CodeBlock, { key: "galley-pre-0" }, codeEl);
  }
  return renderEl("pre", "pre-0", {}, codeEl, preNode, opts);
}

function renderList(
  text: string,
  baseOffset: number,
  baseLines: number,
  opts: DirectOptions,
  cacheRef?: { current: DirectRowCache | undefined },
): ReactNode | undefined {
  if (opts.allowed || opts.disallowed) return;
  const marker = text.slice(0, 2);
  if (marker !== "- " && marker !== "* " && marker !== "+ ") return;
  if (text.includes("\r") || text.includes("\ufeff") || text.includes("]:")) return;
  const firstNl = text.indexOf("\n");
  if (firstNl < 0) return;

  const customUl = isCustom(opts.components, "ul");
  const customLi = isCustom(opts.components, "li");
  const needLiNodes = customUl || customLi;

  const prev = cacheRef?.current;
  let elements: ReactNode[];
  let hastNodes: ElementContent[] | undefined;
  let offset: number;
  let line: number;
  let itemIndex: number;

  if (
    prev?.kind === "list" &&
    prev.marker === marker &&
    prev.partOffset === baseOffset &&
    prev.partLines === baseLines &&
    prev.components === opts.components &&
    prev.urlTransform === opts.urlTransform &&
    text.startsWith(prev.prefix)
  ) {
    elements = prev.elements.slice();
    hastNodes = customUl && prev.hastNodes ? prev.hastNodes.slice() : undefined;
    offset = prev.rowStart;
    line = prev.lineNum;
    itemIndex = elements.length >> 1;
  } else {
    elements = ["\n"];
    hastNodes = customUl ? [newlineText] : undefined;
    offset = 0;
    line = baseLines + 1;
    itemIndex = 0;
  }

  let lastRowStart = offset;
  let lastRowEnd = offset;
  let lastLine = line;
  let lastElemCount = elements.length;
  let lastHastCount = hastNodes?.length ?? 0;

  while (offset < text.length) {
    const nl = text.indexOf("\n", offset);
    const rowEnd = nl < 0 ? text.length : nl;
    if (!text.startsWith(marker, offset)) return;
    const value = text.slice(offset + 2, rowEnd);
    if (!paragraphStart.test(value) || /[ \t]$/.test(value)) return;
    if (opts.gfm && /^\[[ xX]\]\s/.test(value)) return;

    const rendered = renderInline(value, line, baseOffset + offset, 2, needLiNodes, opts);
    if (!rendered) return;

    lastRowStart = offset;
    lastRowEnd = rowEnd;
    lastLine = line;
    lastElemCount = elements.length;
    lastHastCount = hastNodes?.length ?? 0;

    const liNode: Element | undefined = needLiNodes
      ? {
          type: "element",
          tagName: "li",
          properties: {},
          children: rendered.nodes!,
          position: pos(line, baseOffset + offset, 0, rowEnd - offset),
        }
      : undefined;
    elements.push(renderEl("li", "li-" + itemIndex++, {}, rendered.children, liNode, opts), "\n");
    if (hastNodes && liNode) hastNodes.push(liNode, newlineText);

    if (nl < 0) {
      offset = text.length;
      break;
    }
    offset = nl + 1;
    line++;
  }

  if (itemIndex < 2) return;

  if (cacheRef) {
    cacheRef.current = {
      kind: "list",
      marker,
      partOffset: baseOffset,
      partLines: baseLines,
      components: opts.components,
      urlTransform: opts.urlTransform,
      prefix: text.slice(0, lastRowStart),
      rowStart: lastRowStart,
      lineNum: lastLine,
      elements: elements.slice(0, lastElemCount),
      hastNodes: hastNodes ? hastNodes.slice(0, lastHastCount) : undefined,
    };
  }

  const ulNode: Element | undefined = customUl
    ? {
        type: "element",
        tagName: "ul",
        properties: {},
        children: hastNodes!,
        position: {
          start: { line: baseLines + 1, column: 1, offset: baseOffset },
          end: {
            line: lastLine,
            column: lastRowEnd - lastRowStart + 1,
            offset: baseOffset + lastRowEnd,
          },
        },
      }
    : undefined;
  const ulEl = renderEl("ul", "ul-0", {}, elements, ulNode, opts);
  return opts.live
    ? createElement(RowContainer, { key: "galley-ul-0", node: emptyRowNode }, ulEl)
    : ulEl;
}

function parsePipeCells(
  row: string,
  line: number,
  lineOffset: number,
  align: ReadonlyArray<"left" | "right" | "center" | null>,
  cellTag: "th" | "td",
  needCellNodes: boolean,
  opts: DirectOptions,
): { elements: ReactNode[]; nodes: ElementContent[] | undefined } | undefined {
  if (row === "|" || !row.startsWith("|") || !row.endsWith("|")) return;
  const elements: ReactNode[] = [];
  const nodes: ElementContent[] | undefined = needCellNodes ? [newlineText] : undefined;
  let left = 0;
  let col = 0;
  while (left < row.length - 1) {
    const right = row.indexOf("|", left + 1);
    if (right < 0 || row[left + 1] !== " " || row[right - 1] !== " ") return;
    const value = row.slice(left + 2, right - 1);
    if (!value || /^[ \t]|[ \t]$/.test(value)) return;
    const rendered = renderInline(value, line, lineOffset, left + 2, needCellNodes, opts);
    if (!rendered) return;
    if (col >= align.length) return;
    const cellAlign = align[col];
    const end = right === row.length - 1 ? row.length : right;
    const cellNode: Element | undefined = needCellNodes
      ? {
          type: "element",
          tagName: cellTag,
          properties: cellAlign ? { align: cellAlign } : {},
          children: rendered.nodes!,
          position: pos(line, lineOffset, left, end),
        }
      : undefined;
    const props: Record<string, unknown> = cellAlign ? { style: { textAlign: cellAlign } } : {};
    elements.push(renderEl(cellTag, cellTag + "-" + col, props, rendered.children, cellNode, opts));
    if (nodes && cellNode) nodes.push(cellNode, newlineText);
    left = right;
    col++;
  }
  if (col !== align.length) return;
  return { elements, nodes };
}

function renderTable(
  text: string,
  baseOffset: number,
  baseLines: number,
  opts: DirectOptions,
  cacheRef?: { current: DirectRowCache | undefined },
): ReactNode | undefined {
  if (!opts.gfm || opts.allowed || opts.disallowed) return;
  if (!text.startsWith("|") || text.includes("\r") || text.includes("\ufeff") || text.includes("]:"))
    return;

  const customTable = isCustom(opts.components, "table");
  const customThead = isCustom(opts.components, "thead");
  const customTbody = isCustom(opts.components, "tbody");
  const customTr = isCustom(opts.components, "tr");
  const customTh = isCustom(opts.components, "th");
  const customTd = isCustom(opts.components, "td");
  const needTheadNode = customTable || customThead;
  const needTbodyNode = customTable || customTbody;
  const needBodyRowNodes = needTbodyNode || customTr;
  const needTdNodes = needBodyRowNodes || customTd;

  const prev = cacheRef?.current;
  let align: ReadonlyArray<"left" | "right" | "center" | null>;
  let theadEl: ReactElement;
  let theadNode: Element | undefined;
  let tbodyStartLine: number;
  let tbodyStartOffset: number;
  let elements: ReactNode[];
  let hastNodes: ElementContent[] | undefined;
  let offset: number;
  let line: number;

  if (
    prev?.kind === "table" &&
    prev.partOffset === baseOffset &&
    prev.partLines === baseLines &&
    prev.components === opts.components &&
    prev.urlTransform === opts.urlTransform &&
    text.startsWith(prev.prefix)
  ) {
    align = prev.align!;
    theadEl = prev.theadEl!;
    theadNode = prev.theadNode;
    tbodyStartLine = prev.tbodyStartLine!;
    tbodyStartOffset = prev.tbodyStartOffset!;
    elements = prev.elements.slice();
    hastNodes = needTbodyNode && prev.hastNodes ? prev.hastNodes.slice() : undefined;
    offset = prev.rowStart;
    line = prev.lineNum;
  } else {
    const nl1 = text.indexOf("\n");
    if (nl1 < 0) return;
    const nl2 = text.indexOf("\n", nl1 + 1);
    if (nl2 < 0) return;

    const headerRow = text.slice(0, nl1);
    const delimRow = text.slice(nl1 + 1, nl2);
    if (!delimRow.startsWith("|") || !delimRow.endsWith("|") || delimRow === "|") return;

    const parsedAlign: Array<"left" | "right" | "center" | null> = [];
    let left = 0;
    while (left < delimRow.length - 1) {
      const right = delimRow.indexOf("|", left + 1);
      if (right < 0) return;
      const cell = delimRow.slice(left + 1, right).trim();
      const match = delimCell.exec(cell);
      if (!match) return;
      const l = Boolean(match[1]);
      const r = Boolean(match[2]);
      parsedAlign.push(l && r ? "center" : l ? "left" : r ? "right" : null);
      left = right;
    }
    if (!parsedAlign.length) return;
    align = parsedAlign;

    const needHeaderRowNodes = needTheadNode || customTr;
    const needThNodes = needHeaderRowNodes || customTh;
    const headerCells = parsePipeCells(
      headerRow,
      baseLines + 1,
      baseOffset,
      align,
      "th",
      needThNodes,
      opts,
    );
    if (!headerCells) return;

    const headerPos = needHeaderRowNodes ? pos(baseLines + 1, baseOffset, 0, headerRow.length) : undefined;
    const headerTrNode: Element | undefined = needHeaderRowNodes
      ? {
          type: "element",
          tagName: "tr",
          properties: {},
          children: headerCells.nodes!,
          position: headerPos,
        }
      : undefined;
    const headerTrEl = renderEl("tr", "tr-0", {}, headerCells.elements, headerTrNode, opts);
    theadNode = needTheadNode
      ? {
          type: "element",
          tagName: "thead",
          properties: {},
          children: [newlineText, headerTrNode!, newlineText],
          position: headerPos,
        }
      : undefined;
    theadEl = renderEl("thead", "thead-0", {}, headerTrEl, theadNode, opts) as ReactElement;

    offset = nl2 + 1;
    if (offset >= text.length) return;
    line = baseLines + 3;
    tbodyStartLine = line;
    tbodyStartOffset = baseOffset + offset;
    elements = [];
    hastNodes = needTbodyNode ? [newlineText] : undefined;
  }

  let lastRowStart = offset;
  let lastRowEnd = offset;
  let lastLine = line;
  let lastElemCount = elements.length;
  let lastHastCount = hastNodes?.length ?? 0;

  while (offset < text.length) {
    const nl = text.indexOf("\n", offset);
    const rowEnd = nl < 0 ? text.length : nl;
    const row = text.slice(offset, rowEnd);
    const cells = parsePipeCells(row, line, baseOffset + offset, align, "td", needTdNodes, opts);
    if (!cells) return;

    lastRowStart = offset;
    lastRowEnd = rowEnd;
    lastLine = line;
    lastElemCount = elements.length;
    lastHastCount = hastNodes?.length ?? 0;

    const trNode: Element | undefined = needBodyRowNodes
      ? {
          type: "element",
          tagName: "tr",
          properties: {},
          children: cells.nodes!,
          position: pos(line, baseOffset + offset, 0, row.length),
        }
      : undefined;
    elements.push(renderEl("tr", "tr-" + elements.length, {}, cells.elements, trNode, opts));
    if (hastNodes && trNode) hastNodes.push(trNode, newlineText);

    if (nl < 0) {
      offset = text.length;
      break;
    }
    offset = nl + 1;
    line++;
  }

  if (!elements.length) return;

  if (cacheRef) {
    cacheRef.current = {
      kind: "table",
      partOffset: baseOffset,
      partLines: baseLines,
      components: opts.components,
      urlTransform: opts.urlTransform,
      prefix: text.slice(0, lastRowStart),
      rowStart: lastRowStart,
      lineNum: lastLine,
      align,
      theadEl,
      theadNode,
      tbodyStartLine,
      tbodyStartOffset,
      elements: elements.slice(0, lastElemCount),
      hastNodes: hastNodes ? hastNodes.slice(0, lastHastCount) : undefined,
    };
  }

  const endPoint = {
    line: lastLine,
    column: lastRowEnd - lastRowStart + 1,
    offset: baseOffset + lastRowEnd,
  };
  const tbodyNode: Element | undefined = needTbodyNode
    ? {
        type: "element",
        tagName: "tbody",
        properties: {},
        children: hastNodes!,
        position: {
          start: { line: tbodyStartLine, column: 1, offset: tbodyStartOffset },
          end: endPoint,
        },
      }
    : undefined;
  const tbodyEl = renderEl(
    "tbody",
    "tbody-0",
    {},
    elements.length === 1 ? elements[0] : elements,
    tbodyNode,
    opts,
  );
  const tableNode: Element | undefined = customTable
    ? {
        type: "element",
        tagName: "table",
        properties: {},
        children: [newlineText, theadNode!, newlineText, tbodyNode!, newlineText],
        position: {
          start: { line: baseLines + 1, column: 1, offset: baseOffset },
          end: endPoint,
        },
      }
    : undefined;
  const tableEl = renderEl("table", "table-0", {}, [theadEl, tbodyEl], tableNode, opts);
  return opts.live
    ? createElement(RowContainer, { key: "galley-table-0", node: emptyRowNode }, tableEl)
    : tableEl;
}

/**
 * Render simple paragraphs, flush-left fences, tight lists, and GFM tables
 * directly to React elements without constructing a unified processor.
 * Returns undefined for any syntax that needs the full remark pipeline.
 */
export function renderDirect(
  text: string,
  offset: number,
  lines: number,
  opts: DirectOptions,
  rowCache?: { current: DirectRowCache | undefined },
): ReactNode | undefined {
  if (!text) return null;
  const ch = text[0]!;
  if (ch === "`" || ch === "~") {
    const code = renderCode(text, offset, lines, opts);
    if (code !== undefined) return code;
  }
  if (ch === "-" || ch === "*" || ch === "+") {
    const list = renderList(text, offset, lines, opts, rowCache);
    if (list !== undefined) return list;
  }
  if (ch === "|" && opts.gfm) {
    const table = renderTable(text, offset, lines, opts, rowCache);
    if (table !== undefined) return table;
  }
  // A single-line intro paragraph before a tight list stays in one section
  // because `- ` can continue an earlier list. Render both parts directly.
  if (!opts.allowed && !opts.disallowed) {
    const sep = text.indexOf("\n\n");
    if (sep > 0 && sep + 4 < text.length && text.indexOf("\n") === sep) {
      const marker = text.slice(sep + 2, sep + 4);
      if (marker === "- " || marker === "* " || marker === "+ ") {
        const list = renderList(text.slice(sep + 2), offset + sep + 2, lines + 2, opts, rowCache);
        if (list !== undefined) {
          const lead = renderParagraphs(text.slice(0, sep), offset, lines, opts);
          if (lead !== undefined) return [lead, "\n", list];
        }
      }
    }
  }
  return renderParagraphs(text, offset, lines, opts);
}
