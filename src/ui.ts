import { inspectPureCss, type PureCssOptions, type PureCssReport, parsePureCss } from "./css/index";
import { type PureParseResult, runSafe } from "./errors";
import { inspectPureFn, type PureFnOptions, type PureFnReport, parsePureFn } from "./fn/index";
import { inspectPureHtml, type PureHtmlOptions, type PureHtmlReport, parsePureHtml } from "./html";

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

export function inspectPureUi(input: PureUiInput, options: PureUiOptions = {}): PureUiReport {
  const html =
    input.html !== undefined ? inspectPureHtml(input.html, buildHtmlOptions(options)) : undefined;
  const css =
    input.css !== undefined ? inspectPureCss(input.css, buildCssOptions(options)) : undefined;
  const fn = input.fn !== undefined ? inspectPureFn(input.fn, options.fn) : undefined;
  const changed = Boolean(html?.changed || css?.changed);

  return { html, css, fn, changed };
}

export function parsePureUi<
  T extends (...args: never[]) => unknown = (...args: never[]) => unknown,
>(input: PureUiInput, options: PureUiOptions<Parameters<T>, ReturnType<T>> = {}): PureUiResult<T> {
  const html =
    input.html !== undefined
      ? parsePureHtml(input.html, buildHtmlOptions(options as PureUiOptions))
      : undefined;
  const css =
    input.css !== undefined
      ? parsePureCss(input.css, buildCssOptions(options as PureUiOptions))
      : undefined;
  const fn = input.fn !== undefined ? parsePureFn<T>(input.fn, options.fn) : undefined;

  return { html, css, fn };
}

export function safeParsePureUi<
  T extends (...args: never[]) => unknown = (...args: never[]) => unknown,
>(
  input: PureUiInput,
  options: PureUiOptions<Parameters<T>, ReturnType<T>> = {},
): PureParseResult<PureUiResult<T>> {
  return runSafe(() => parsePureUi<T>(input, options));
}
