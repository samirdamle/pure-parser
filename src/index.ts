import { PureParseError, type PureParseErrorCode, type SourceLocation } from "./errors";
import {
  DEFAULT_PURE_FN_LIMITS,
  parsePureFn,
  type PureFnLimits,
  type PureFnOptions,
} from "./fn/index";
import {
  INHERENTLY_UNSAFE_TAGS,
  inspectPureHtml,
  parsePureHtml,
  PRESENTATION_TAGS,
  type ClassAllowlist,
  type PureHtmlOptions,
  type PureHtmlReport,
} from "./html";

export interface PureParser {
  fn: typeof parsePureFn;
  html: typeof parsePureHtml;
  inspectHtml: typeof inspectPureHtml;
}

export const pureParser: PureParser = {
  fn: parsePureFn,
  html: parsePureHtml,
  inspectHtml: inspectPureHtml,
};

export {
  DEFAULT_PURE_FN_LIMITS,
  INHERENTLY_UNSAFE_TAGS,
  inspectPureHtml,
  parsePureFn,
  parsePureHtml,
  PRESENTATION_TAGS,
  PureParseError,
};

export type {
  ClassAllowlist,
  PureFnLimits,
  PureFnOptions,
  PureHtmlOptions,
  PureHtmlReport,
  PureParseErrorCode,
  SourceLocation,
};
