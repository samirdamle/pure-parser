import { parsePureFn, PureParseError } from "./fn";
import { parsePureHtml, PRESENTATION_TAGS, type PureHtmlOptions } from "./html";

export interface PureParser {
  fn: typeof parsePureFn;
  html: typeof parsePureHtml;
}

export const pureParser: PureParser = {
  fn: parsePureFn,
  html: parsePureHtml,
};

export { parsePureFn, parsePureHtml, PureParseError, PRESENTATION_TAGS };
export type { PureHtmlOptions };
