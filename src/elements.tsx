"use client";

import { cloneElement, Component, createRef, isValidElement, useState } from "react";
import type { ComponentProps } from "react";
import type { ExtraProps } from "react-markdown";

// React resets the native selection when it appends to a text node or
// replaces it as a paragraph gains its first inline element.
function textPoint(node: Node, offset: number) {
  // Formatting can replace the text node itself. Its preceding sibling
  // still identifies the slot, and the prefix guards against edits.
  const { parentNode, previousSibling } = node;
  const prefix = node.nodeValue!.slice(0, offset);
  return () => {
    const next = previousSibling ? previousSibling.nextSibling : parentNode?.firstChild;
    return next?.isConnected &&
      next.nodeType === Node.TEXT_NODE &&
      next.nodeValue?.startsWith(prefix)
      ? next
      : null;
  };
}

type ParagraphProps = ComponentProps<"p"> & ExtraProps;
export class Paragraph extends Component<ParagraphProps, Record<string, never>, () => void> {
  private readonly element = createRef<HTMLParagraphElement>();

  getSnapshotBeforeUpdate() {
    const el = this.element.current;
    if (!el || el.isContentEditable) return null;
    const selection = el.ownerDocument.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
    const { anchorNode, focusNode, anchorOffset, focusOffset } = selection;
    if (
      anchorNode?.nodeType !== Node.TEXT_NODE ||
      focusNode?.nodeType !== Node.TEXT_NODE ||
      (!el.contains(anchorNode) && !el.contains(focusNode))
    )
      return null;
    const anchor = textPoint(anchorNode, anchorOffset);
    const focus = textPoint(focusNode, focusOffset);
    return () => {
      if (
        selection.anchorNode === anchorNode &&
        selection.anchorOffset === anchorOffset &&
        selection.focusNode === focusNode &&
        selection.focusOffset === focusOffset
      )
        return;
      const start = anchor();
      const end = focus();
      if (start && end) selection.setBaseAndExtent(start, anchorOffset, end, focusOffset);
    };
  }

  componentDidUpdate(_previous: ParagraphProps, _state: unknown, restore?: () => void) {
    restore?.();
  }

  render() {
    const { node, ...props } = this.props;
    return <p {...props} ref={this.element} />;
  }
}

// Markdown supplies a trailing newline even while the last line is still changing.
// Give that line its own text node. Keep complete lines that arrive together in
// one node, so selecting code survives an append without a React child per token.
function CodeLines({ text }: { text: string }) {
  const end = text.lastIndexOf("\n", text.length - 2) + 1;
  const [cuts, setCuts] = useState<number[]>(() => (end ? [end] : []));
  const previous = cuts.at(-1) ?? 0;
  if (end > previous) {
    // Keep the former last line separate even when a whole batch follows it.
    const first = text.indexOf("\n", previous) + 1;
    setCuts(first < end ? [...cuts, first, end] : [...cuts, end]);
  } else if (end < previous) {
    // The third closing backtick removes the first two from the code.
    // Keep earlier text nodes intact when the visible code gets shorter.
    const retained = cuts.filter((cut) => cut < end && text[cut - 1] === "\n");
    if (end) retained.push(end);
    setCuts(retained);
  }
  const parts = [];
  let start = 0;
  for (const cut of cuts) {
    if (text[cut - 1] !== "\n") continue; // A correction moved this line break.
    // The synthetic LF can become a real CRLF. Keep the separator with the
    // following text so this change leaves the selected line untouched.
    const next = cut - (text[cut - 2] === "\r" ? 2 : 1);
    parts.push(text.slice(start, next));
    start = next;
  }
  parts.push(text.slice(start, -1), text.slice(-1));
  return parts;
}

export function CodeBlock({ node, children, ...props }: ComponentProps<"pre"> & ExtraProps) {
  if (
    isValidElement<ComponentProps<"code">>(children) &&
    children.type === "code" &&
    typeof children.props.children === "string"
  ) {
    children = cloneElement(children, {}, <CodeLines text={children.props.children} />);
  }
  return <pre {...props}>{children}</pre>;
}
