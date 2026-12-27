import {
  type CssClassAllowlist,
  DEFAULT_PURE_CSS_LIMITS,
  inspectPureCss,
  PRESENTATION_CSS_PROPERTIES,
  type PureCssAtRule,
  type PureCssLimits,
  type PureCssOptions,
  type PureCssRemovedProperty,
  type PureCssReport,
  parsePureCss,
  parsePureStyleSheet,
} from "./css/index";
import { PureParseError, type PureParseErrorCode, type SourceLocation } from "./errors";
import {
  type CompiledPureFn,
  compilePureFn,
  createPureFnCache,
  DEFAULT_PURE_FN_LIMITS,
  inspectPureFn,
  type LruAstCache,
  type PureFnCacheOptions,
  type PureFnLimits,
  type PureFnOptions,
  type PureFnReport,
  parsePureFn,
} from "./fn/index";
import {
  type ClassAllowlist,
  createDomPurifyConfig,
  INHERENTLY_UNSAFE_TAGS,
  inspectPureHtml,
  PRESENTATION_TAGS,
  type PureHtmlOptions,
  type PureHtmlReport,
  parsePureHtml,
} from "./html";
import {
  inspectPureUi,
  type PureUiInput,
  type PureUiOptions,
  type PureUiReport,
  type PureUiResult,
  parsePureUi,
  type SharedClassAllowlist,
} from "./ui";

export interface PureParser {
  fn: typeof parsePureFn;
  compileFn: typeof compilePureFn;
  inspectFn: typeof inspectPureFn;
  html: typeof parsePureHtml;
  inspectHtml: typeof inspectPureHtml;
  css: typeof parsePureCss;
  inspectCss: typeof inspectPureCss;
  styleSheet: typeof parsePureStyleSheet;
  ui: typeof parsePureUi;
  inspectUi: typeof inspectPureUi;
}

export const pureParser: PureParser = {
  fn: parsePureFn,
  compileFn: compilePureFn,
  inspectFn: inspectPureFn,
  html: parsePureHtml,
  inspectHtml: inspectPureHtml,
  css: parsePureCss,
  inspectCss: inspectPureCss,
  styleSheet: parsePureStyleSheet,
  ui: parsePureUi,
  inspectUi: inspectPureUi,
};

export type {
  ClassAllowlist,
  CompiledPureFn,
  CssClassAllowlist,
  LruAstCache,
  PureCssAtRule,
  PureCssLimits,
  PureCssOptions,
  PureCssRemovedProperty,
  PureCssReport,
  PureFnCacheOptions,
  PureFnLimits,
  PureFnOptions,
  PureFnReport,
  PureHtmlOptions,
  PureHtmlReport,
  PureParseErrorCode,
  PureUiInput,
  PureUiOptions,
  PureUiReport,
  PureUiResult,
  SharedClassAllowlist,
  SourceLocation,
};
export {
  compilePureFn,
  createDomPurifyConfig,
  createPureFnCache,
  DEFAULT_PURE_CSS_LIMITS,
  DEFAULT_PURE_FN_LIMITS,
  INHERENTLY_UNSAFE_TAGS,
  inspectPureCss,
  inspectPureFn,
  inspectPureHtml,
  inspectPureUi,
  PRESENTATION_CSS_PROPERTIES,
  PRESENTATION_TAGS,
  PureParseError,
  parsePureCss,
  parsePureFn,
  parsePureHtml,
  parsePureStyleSheet,
  parsePureUi,
};
