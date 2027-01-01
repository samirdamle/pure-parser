import {
  CSS_POLICY_PRESETS,
  type CssClassAllowlist,
  type CssPolicyPresetName,
  createCssPolicy,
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
  safeParsePureCss,
} from "./css/index";
import {
  PureParseError,
  type PureParseErrorCode,
  type PureParseResult,
  type SourceLocation,
} from "./errors";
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
  safeCompilePureFn,
  safeParsePureFn,
} from "./fn/index";
import {
  type ClassAllowlist,
  createDomPurifyConfig,
  createHtmlPolicy,
  HTML_POLICY_PRESETS,
  type HtmlPolicyPresetName,
  INHERENTLY_UNSAFE_TAGS,
  inspectPureHtml,
  PRESENTATION_TAGS,
  type PureHtmlOptions,
  type PureHtmlReport,
  parsePureHtml,
  safeParsePureHtml,
} from "./html";
import {
  inspectPureUi,
  type PureUiInput,
  type PureUiOptions,
  type PureUiReport,
  type PureUiResult,
  parsePureUi,
  type SharedClassAllowlist,
  safeParsePureUi,
} from "./ui";

export interface PureParser {
  fn: typeof parsePureFn;
  safeFn: typeof safeParsePureFn;
  compileFn: typeof compilePureFn;
  safeCompileFn: typeof safeCompilePureFn;
  inspectFn: typeof inspectPureFn;
  html: typeof parsePureHtml;
  safeHtml: typeof safeParsePureHtml;
  inspectHtml: typeof inspectPureHtml;
  css: typeof parsePureCss;
  safeCss: typeof safeParsePureCss;
  inspectCss: typeof inspectPureCss;
  styleSheet: typeof parsePureStyleSheet;
  ui: typeof parsePureUi;
  safeUi: typeof safeParsePureUi;
  inspectUi: typeof inspectPureUi;
}

export const pureParser: PureParser = {
  fn: parsePureFn,
  safeFn: safeParsePureFn,
  compileFn: compilePureFn,
  safeCompileFn: safeCompilePureFn,
  inspectFn: inspectPureFn,
  html: parsePureHtml,
  safeHtml: safeParsePureHtml,
  inspectHtml: inspectPureHtml,
  css: parsePureCss,
  safeCss: safeParsePureCss,
  inspectCss: inspectPureCss,
  styleSheet: parsePureStyleSheet,
  ui: parsePureUi,
  safeUi: safeParsePureUi,
  inspectUi: inspectPureUi,
};

export type {
  ClassAllowlist,
  CompiledPureFn,
  CssClassAllowlist,
  CssPolicyPresetName,
  HtmlPolicyPresetName,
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
  PureParseResult,
  PureUiInput,
  PureUiOptions,
  PureUiReport,
  PureUiResult,
  SharedClassAllowlist,
  SourceLocation,
};
export {
  CSS_POLICY_PRESETS,
  compilePureFn,
  createCssPolicy,
  createDomPurifyConfig,
  createHtmlPolicy,
  createPureFnCache,
  DEFAULT_PURE_CSS_LIMITS,
  DEFAULT_PURE_FN_LIMITS,
  HTML_POLICY_PRESETS,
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
  safeCompilePureFn,
  safeParsePureCss,
  safeParsePureFn,
  safeParsePureHtml,
  safeParsePureUi,
};
