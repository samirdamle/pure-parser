import sanitizeHtml from "sanitize-html";
import { PureParseError } from "./fn";

export interface PureHtmlOptions {
  /** Override the default list of safe presentation tags */
  allowedTags?: string[];
  /** Allow <a> tags restricted to https: and mailto: schemes (default: false) */
  allowLinks?: boolean;
  /** If true, throws PureParseError instead of stripping unsafe tags/attributes (default: false) */
  strict?: boolean;
}

export const PRESENTATION_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "hr", "div", "span",
  "b", "i", "strong", "em", "u", "s", "code", "pre", "blockquote",
  "ul", "ol", "li",
  "table", "thead", "tbody", "tr", "th", "td",
];

export function parsePureHtml(dirtyHtml: string, options: PureHtmlOptions = {}): string {
  const tags =
    options.allowedTags ??
    (options.allowLinks ? [...PRESENTATION_TAGS, "a"] : PRESENTATION_TAGS);

  const sanitized = sanitizeHtml(dirtyHtml, {
    allowedTags: tags,
    allowedAttributes: options.allowLinks
      ? { a: ["href", "title"], "*": ["class"] }
      : { "*": ["class"] },
    allowedSchemes: ["https", "mailto"],
    disallowedTagsMode: "discard",
  });

  if (options.strict && sanitized.trim() !== dirtyHtml.trim()) {
    throw new PureParseError(
      "HTML input contained disallowed tags, attributes, or unsafe URL schemes"
    );
  }

  return sanitized;
}
