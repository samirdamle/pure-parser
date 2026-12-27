import { PureParseError, type PureParseErrorCode, type SourceLocation } from "./errors";
import {
  DEFAULT_PURE_FN_LIMITS,
  inspectPureFn,
  type PureFnLimits,
  type PureFnOptions,
  type PureFnReport,
  parsePureFn,
} from "./fn/index";
import {
  type ClassAllowlist,
  INHERENTLY_UNSAFE_TAGS,
  inspectPureHtml,
  PRESENTATION_TAGS,
  type PureHtmlOptions,
  type PureHtmlReport,
  parsePureHtml,
} from "./html";

export interface PureParser {
  fn: typeof parsePureFn;
  inspectFn: typeof inspectPureFn;
  html: typeof parsePureHtml;
  inspectHtml: typeof inspectPureHtml;
}

export const pureParser: PureParser = {
  fn: parsePureFn,
  inspectFn: inspectPureFn,
  html: parsePureHtml,
  inspectHtml: inspectPureHtml,
};

export type {
  ClassAllowlist,
  PureFnLimits,
  PureFnOptions,
  PureFnReport,
  PureHtmlOptions,
  PureHtmlReport,
  PureParseErrorCode,
  SourceLocation,
};
export {
  DEFAULT_PURE_FN_LIMITS,
  INHERENTLY_UNSAFE_TAGS,
  inspectPureFn,
  inspectPureHtml,
  PRESENTATION_TAGS,
  PureParseError,
  parsePureFn,
  parsePureHtml,
};
