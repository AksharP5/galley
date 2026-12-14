"use client";

import { createMarkdown } from "./renderer.js";

export { defaultUrlTransform } from "react-markdown";
export type { AllowElement, Components, ExtraProps, Options, UrlTransform } from "react-markdown";
export type { GalleyProps } from "./renderer.js";

/** Pass the complete Markdown source on each update. Use one React key per reply. */
export const Galley = createMarkdown();
export default Galley;
