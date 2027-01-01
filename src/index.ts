import {
  CSS_POLICY_PRESETS,
  type CssClassAllowlist,
  type CssPolicyPresetName,
  createCssPolicy,
  DEFAULT_PURE_CSS_LIMITS,
  PRESENTATION_CSS_PROPERTIES,
  type PureCssAtRule,
  type PureCssLimits,
  type PureCssOptions,
  type PureCssRemovedProperty,
  type PureCssReport,
  pureInspectCss,
  pureParseCss,
  pureParseStyleSheet,
  safePureParseCss,
} from "./css/index";
import {
  PureParseError,
  type PureParseErrorCode,
  type PureParseResult,
  type SourceLocation,
} from "./errors";
import {
  type CompiledPureFn,
  createPureFnCache,
  DEFAULT_PURE_FN_LIMITS,
  type LruAstCache,
  type PureFnCacheOptions,
  type PureFnLimits,
  type PureFnOptions,
  type PureFnReport,
  pureCompileFn,
  pureInspectFn,
  pureParseFn,
  safePureCompileFn,
  safePureParseFn,
} from "./fn/index";
import {
  type ClassAllowlist,
  createDomPurifyConfig,
  createHtmlPolicy,
  DEFAULT_PURE_HTML_LIMITS,
  HTML_POLICY_PRESETS,
  type HtmlPolicyPresetName,
  INHERENTLY_UNSAFE_TAGS,
  PRESENTATION_TAGS,
  type PureHtmlLimits,
  type PureHtmlOptions,
  type PureHtmlReport,
  pureInspectHtml,
  pureParseHtml,
  safePureParseHtml,
} from "./html";
import {
  type PureUiInput,
  type PureUiOptions,
  type PureUiReport,
  type PureUiResult,
  pureInspectUi,
  pureParseUi,
  type SharedClassAllowlist,
  safePureParseUi,
} from "./ui";

export interface PureParser {
  fn: typeof pureParseFn;
  safeFn: typeof safePureParseFn;
  compileFn: typeof pureCompileFn;
  safeCompileFn: typeof safePureCompileFn;
  inspectFn: typeof pureInspectFn;
  html: typeof pureParseHtml;
  safeHtml: typeof safePureParseHtml;
  inspectHtml: typeof pureInspectHtml;
  css: typeof pureParseCss;
  safeCss: typeof safePureParseCss;
  inspectCss: typeof pureInspectCss;
  styleSheet: typeof pureParseStyleSheet;
  ui: typeof pureParseUi;
  safeUi: typeof safePureParseUi;
  inspectUi: typeof pureInspectUi;
}

export const pureParser: PureParser = {
  fn: pureParseFn,
  safeFn: safePureParseFn,
  compileFn: pureCompileFn,
  safeCompileFn: safePureCompileFn,
  inspectFn: pureInspectFn,
  html: pureParseHtml,
  safeHtml: safePureParseHtml,
  inspectHtml: pureInspectHtml,
  css: pureParseCss,
  safeCss: safePureParseCss,
  inspectCss: pureInspectCss,
  styleSheet: pureParseStyleSheet,
  ui: pureParseUi,
  safeUi: safePureParseUi,
  inspectUi: pureInspectUi,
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
  PureHtmlLimits,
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
  createCssPolicy,
  createDomPurifyConfig,
  createHtmlPolicy,
  createPureFnCache,
  DEFAULT_PURE_CSS_LIMITS,
  DEFAULT_PURE_FN_LIMITS,
  DEFAULT_PURE_HTML_LIMITS,
  HTML_POLICY_PRESETS,
  INHERENTLY_UNSAFE_TAGS,
  PRESENTATION_CSS_PROPERTIES,
  PRESENTATION_TAGS,
  PureParseError,
  pureCompileFn,
  pureInspectCss,
  pureInspectFn,
  pureInspectHtml,
  pureInspectUi,
  pureParseCss,
  pureParseFn,
  pureParseHtml,
  pureParseStyleSheet,
  pureParseUi,
  safePureCompileFn,
  safePureParseCss,
  safePureParseFn,
  safePureParseHtml,
  safePureParseUi,
};
