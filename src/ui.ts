import { type PureCssOptions, type PureCssReport, pureInspectCss, pureParseCss } from "./css/index";
import { type PureParseResult, runSafe } from "./errors";
import { type PureFnOptions, type PureFnReport, pureInspectFn, pureParseFn } from "./fn/index";
import { type PureHtmlOptions, type PureHtmlReport, pureInspectHtml, pureParseHtml } from "./html";

export interface PureUiInput {
  html?: string;
  css?: string;
  fn?: string;
}

export type SharedClassAllowlist =
  boolean | readonly string[] | RegExp | ((className: string) => boolean);

export interface PureUiOptions<Args extends unknown[] = unknown[], Result = unknown> {
  /** Shared class allowlist applied to both HTML and CSS */
  allowClasses?: SharedClassAllowlist;
  /** Container selector prefix applied to CSS rules */
  scope?: string;
  /** Throw PureParseError on disallowed HTML or CSS content */
  strict?: boolean;
  /** Additional HTML sanitizer options */
  html?: Omit<PureHtmlOptions, "allowClasses" | "strict">;
  /** Additional CSS sanitizer options */
  css?: Omit<PureCssOptions, "allowClasses" | "scope" | "strict">;
  /** Additional pure function parser options */
  fn?: PureFnOptions<Args, Result>;
}

export interface PureUiReport {
  html?: PureHtmlReport;
  css?: PureCssReport;
  fn?: PureFnReport;
  changed: boolean;
}

export interface PureUiResult<
  T extends (...args: never[]) => unknown = (...args: never[]) => unknown,
> {
  html?: string;
  css?: string;
  fn?: T;
}

function buildHtmlOptions(options: PureUiOptions): PureHtmlOptions {
  return {
    ...options.html,
    allowClasses: options.allowClasses,
    strict: options.strict,
  };
}

function buildCssOptions(options: PureUiOptions): PureCssOptions {
  return {
    ...options.css,
    allowClasses: options.allowClasses,
    scope: options.scope,
    strict: options.strict,
  };
}

export function pureInspectUi(input: PureUiInput, options: PureUiOptions = {}): PureUiReport {
  const html =
    input.html !== undefined ? pureInspectHtml(input.html, buildHtmlOptions(options)) : undefined;
  const css =
    input.css !== undefined ? pureInspectCss(input.css, buildCssOptions(options)) : undefined;
  const fn = input.fn !== undefined ? pureInspectFn(input.fn, options.fn) : undefined;
  const changed = Boolean(html?.changed || css?.changed);

  return { html, css, fn, changed };
}

export function pureParseUi<
  T extends (...args: never[]) => unknown = (...args: never[]) => unknown,
>(input: PureUiInput, options: PureUiOptions<Parameters<T>, ReturnType<T>> = {}): PureUiResult<T> {
  const html =
    input.html !== undefined
      ? pureParseHtml(input.html, buildHtmlOptions(options as PureUiOptions))
      : undefined;
  const css =
    input.css !== undefined
      ? pureParseCss(input.css, buildCssOptions(options as PureUiOptions))
      : undefined;
  const fn = input.fn !== undefined ? pureParseFn<T>(input.fn, options.fn) : undefined;

  return { html, css, fn };
}

export function safePureParseUi<
  T extends (...args: never[]) => unknown = (...args: never[]) => unknown,
>(
  input: PureUiInput,
  options: PureUiOptions<Parameters<T>, ReturnType<T>> = {},
): PureParseResult<PureUiResult<T>> {
  return runSafe(() => pureParseUi<T>(input, options));
}
