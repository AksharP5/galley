"use client";

import remarkGfm from "remark-gfm";
import { createMarkdown } from "./renderer.js";

export { defaultUrlTransform } from "react-markdown";
export type { AllowElement, Components, ExtraProps, Options, UrlTransform } from "react-markdown";
export type { GalleyProps } from "./renderer.js";

/** Pass the complete Markdown source on each update. Use one React key per reply. */
export const Galley = createMarkdown(remarkGfm);
export default Galley;
