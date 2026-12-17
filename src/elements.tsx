"use client";

import { cloneElement, Component, isValidElement, useState } from "react";
import type { ComponentProps } from "react";
import type { ExtraProps } from "react-markdown";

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
  private element: HTMLParagraphElement | null = null;
  private readonly initial = typeof this.props.children === "string" ? this.props.children : "";

  getSnapshotBeforeUpdate(previous: ParagraphProps) {
    if (typeof previous.children === "string" && typeof this.props.children === "string")
      return null;
    const el = this.element;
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
    const { node, children, ...props } = this.props;
    const plain = typeof children === "string";
    return (
      <p
        {...props}
        ref={(el) => {
          this.element = el;
          if (!el) return;
          if (plain) updateText(el, children);
          else written.delete(el);
        }}
      >
        {plain ? this.initial : children}
      </p>
    );
  }
}

const written = new WeakMap<Element, string>();

function isText(node: ChildNode | null): node is Text {
  return node?.nodeType === Node.TEXT_NODE;
}

// React renders the initial text, including on the server. Ref callbacks
// update only the changed suffix, even when a hidden reply becomes visible.
// Replacing the whole node would collapse the reader's selection.
function updateText(el: Element, text: string) {
  const before = written.get(el) ?? el.textContent;
  if (before === text) {
    written.set(el, text);
    return;
  }
  written.set(el, text);
  if (text.length > before.length && text.startsWith(before)) {
    const tail = el.lastChild;
    const suffix = text.slice(before.length);
    // Bound the amount of code laid out again when a token arrives.
    // A paragraph needs one text node if formatting later replaces it.
    if (isText(tail) && (tail.length < 512 || el.tagName === "P")) tail.appendData(suffix);
    else el.append(suffix);
    return;
  }

  // Markdown supplies a final newline even while the last line is changing.
  // A correction or a closing fence can also remove several lines.
  let same = before.length - 1;
  if (same < 0 || text.slice(0, same) !== before.slice(0, same)) {
    same = 0;
    while (same < before.length && before[same] === text[same]) same++;
  }
  let remove = before.length - same;
  while (isText(el.lastChild)) {
    const tail = el.lastChild;
    if (tail.length > remove) {
      const suffix = text.slice(same);
      if (tail.length < 512 || el.tagName === "P") {
        tail.replaceData(tail.length - remove, remove, suffix);
      } else {
        tail.deleteData(tail.length - remove, remove);
        if (suffix) el.append(suffix);
      }
      return;
    }
    remove -= tail.length;
    tail.remove();
  }
  el.textContent = text;
}

export function CodeBlock({ node, children, ...props }: ComponentProps<"pre"> & ExtraProps) {
  const code = isValidElement<ComponentProps<"code">>(children) ? children : undefined;
  const text = code?.props.children;
  const [initial] = useState(typeof text === "string" ? text : "");
  if (code?.type === "code" && typeof text === "string") {
    const ref = (el: HTMLElement | null) => {
      if (el) updateText(el, text);
    };
    children = cloneElement(code, { ref }, initial);
  }
  return <pre {...props}>{children}</pre>;
}
