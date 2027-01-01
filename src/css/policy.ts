import { PureParseError } from "../errors";
import type { HostCheckFn } from "../url-hosts";

export type PureCssAtRule = "media" | "supports" | "container" | "keyframes";

export type CssClassAllowlist =
  boolean | readonly string[] | RegExp | ((className: string) => boolean);

export interface PureCssLimits {
  /** Maximum input CSS length in UTF-16 code units (default: 50_000) */
  maxCodeLength: number;
  /** Maximum serialized CSS output length in UTF-16 code units (default: 100_000) */
  maxOutputLength: number;
  /** Maximum CSS rules including at-rules (default: 500) */
  maxRules: number;
  /** Maximum total declarations across all rules (default: 2_000) */
  maxDeclarations: number;
  /** Maximum selector length per rule (default: 256) */
  maxSelectorLength: number;
  /** Maximum compound segments and pseudo-selectors per selector (default: 16) */
  maxSelectorComplexity: number;
  /** Maximum declaration value length (default: 1_000) */
  maxValueLength: number;
  /** Maximum at-rule nesting depth (default: 4) */
  maxNestingDepth: number;
}

export const DEFAULT_PURE_CSS_LIMITS: Readonly<PureCssLimits> = {
  maxCodeLength: 50_000,
  maxOutputLength: 100_000,
  maxRules: 500,
  maxDeclarations: 2_000,
  maxSelectorLength: 256,
  maxSelectorComplexity: 16,
  maxValueLength: 1_000,
  maxNestingDepth: 4,
};

export const PRESENTATION_CSS_PROPERTIES: readonly string[] = [
  // Typography
  "color",
  "font",
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "font-variant",
  "line-height",
  "letter-spacing",
  "word-spacing",
  "text-align",
  "text-decoration",
  "text-decoration-color",
  "text-decoration-line",
  "text-decoration-style",
  "text-decoration-thickness",
  "text-indent",
  "text-overflow",
  "text-transform",
  "text-underline-offset",
  "white-space",
  "word-break",
  "overflow-wrap",
  "hyphens",
  "vertical-align",
  "list-style",
  "list-style-type",
  "list-style-position",
  // Box model and spacing
  "display",
  "box-sizing",
  "width",
  "min-width",
  "max-width",
  "height",
  "min-height",
  "max-height",
  "aspect-ratio",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "margin-inline",
  "margin-block",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "padding-inline",
  "padding-block",
  "overflow",
  "overflow-x",
  "overflow-y",
  // Flex and grid
  "flex",
  "flex-direction",
  "flex-wrap",
  "flex-flow",
  "flex-grow",
  "flex-shrink",
  "flex-basis",
  "align-items",
  "align-self",
  "align-content",
  "justify-content",
  "justify-items",
  "justify-self",
  "place-items",
  "place-content",
  "place-self",
  "gap",
  "row-gap",
  "column-gap",
  "grid",
  "grid-template-columns",
  "grid-template-rows",
  "grid-template-areas",
  "grid-column",
  "grid-row",
  "grid-area",
  "order",
  // Visual presentation
  "background",
  "background-color",
  "border",
  "border-width",
  "border-style",
  "border-color",
  "border-top",
  "border-right",
  "border-bottom",
  "border-left",
  "border-radius",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
  "border-collapse",
  "border-spacing",
  "outline",
  "outline-width",
  "outline-style",
  "outline-color",
  "outline-offset",
  "box-shadow",
  "text-shadow",
  "opacity",
  "visibility",
  "table-layout",
  "caption-side",
];

export const FORBIDDEN_AT_RULES: ReadonlySet<string> = new Set([
  "import",
  "charset",
  "namespace",
  "font-face",
]);

export const SUPPORTED_AT_RULES: ReadonlySet<string> = new Set([
  "media",
  "supports",
  "container",
  "keyframes",
]);

export const SAFE_DISPLAY_VALUES: ReadonlySet<string> = new Set([
  "block",
  "inline",
  "inline-block",
  "flex",
  "inline-flex",
  "grid",
  "inline-grid",
  "none",
  "table",
  "table-row",
  "table-cell",
  "table-header-group",
  "table-row-group",
  "list-item",
]);

export const SAFE_PSEUDO_CLASSES: ReadonlySet<string> = new Set([
  "hover",
  "focus",
  "focus-visible",
  "active",
  "disabled",
  "first-child",
  "last-child",
  "only-child",
  "first-of-type",
  "last-of-type",
  "nth-child",
  "nth-of-type",
  "empty",
  "is",
  "where",
  "not",
]);

export const SAFE_PSEUDO_ELEMENTS: ReadonlySet<string> = new Set([
  "before",
  "after",
  "selection",
  "placeholder",
]);

export const GLOBAL_SELECTORS: ReadonlySet<string> = new Set(["html", "body"]);

export const SAFE_FUNCTIONS: ReadonlySet<string> = new Set([
  "rgb",
  "rgba",
  "hsl",
  "hsla",
  "hwb",
  "lab",
  "lch",
  "oklab",
  "oklch",
  "color-mix",
  "calc",
  "min",
  "max",
  "clamp",
  "repeat",
  "minmax",
  "fit-content",
  "linear-gradient",
  "radial-gradient",
  "conic-gradient",
  "repeating-linear-gradient",
  "repeating-radial-gradient",
  "repeating-conic-gradient",
]);

export const FORBIDDEN_FUNCTIONS: ReadonlySet<string> = new Set([
  "expression",
  "progid",
  "-moz-element",
  "src",
  "image-set",
  "cross-fade",
  "env",
]);

export const UNSAFE_CSS_SCHEMES: ReadonlySet<string> = new Set([
  "javascript",
  "vbscript",
  "data",
  "file",
]);

export function resolveCssLimits(partial?: Partial<PureCssLimits>): PureCssLimits {
  const limits: PureCssLimits = {
    maxCodeLength: partial?.maxCodeLength ?? DEFAULT_PURE_CSS_LIMITS.maxCodeLength,
    maxOutputLength: partial?.maxOutputLength ?? DEFAULT_PURE_CSS_LIMITS.maxOutputLength,
    maxRules: partial?.maxRules ?? DEFAULT_PURE_CSS_LIMITS.maxRules,
    maxDeclarations: partial?.maxDeclarations ?? DEFAULT_PURE_CSS_LIMITS.maxDeclarations,
    maxSelectorLength: partial?.maxSelectorLength ?? DEFAULT_PURE_CSS_LIMITS.maxSelectorLength,
    maxSelectorComplexity:
      partial?.maxSelectorComplexity ?? DEFAULT_PURE_CSS_LIMITS.maxSelectorComplexity,
    maxValueLength: partial?.maxValueLength ?? DEFAULT_PURE_CSS_LIMITS.maxValueLength,
    maxNestingDepth: partial?.maxNestingDepth ?? DEFAULT_PURE_CSS_LIMITS.maxNestingDepth,
  };

  for (const [name, value] of Object.entries(limits)) {
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
      throw new PureParseError(`Limit '${name}' must be a positive integer`, "UNSAFE_CONFIG");
    }
  }

  return limits;
}

export function buildCssClassPredicate(
  allowClasses: CssClassAllowlist | undefined,
): ((className: string) => boolean) | null {
  if (!allowClasses || allowClasses === true) {
    return allowClasses === true ? () => true : null;
  }
  if (typeof allowClasses === "function") {
    return allowClasses;
  }
  if (allowClasses instanceof RegExp) {
    const pattern = allowClasses;
    return (className) => {
      pattern.lastIndex = 0;
      return pattern.test(className);
    };
  }
  const allowedSet = new Set(allowClasses);
  return (className) => allowedSet.has(className);
}

export function decodeCssEscapes(input: string): string {
  const withoutContinuations = input.replace(/\\\r?\n|\\\f/g, "");
  return withoutContinuations.replace(
    /\\([0-9a-fA-F]{1,6})[ \t\r\n\f]?|\\(.)/g,
    (_, hex: string | undefined, literal: string | undefined) => {
      if (hex !== undefined) {
        const codePoint = Number.parseInt(hex, 16);
        if (
          codePoint === 0 ||
          codePoint > 0x10ffff ||
          (codePoint >= 0xd800 && codePoint <= 0xdfff)
        ) {
          return "\ufffd";
        }
        return String.fromCodePoint(codePoint);
      }
      return literal ?? "";
    },
  );
}

export function detectDisallowedCssScheme(
  rawUrl: string,
  allowedSchemes: ReadonlySet<string>,
  allowProtocolRelative: boolean,
): string | null {
  const normalized = decodeCssEscapes(rawUrl).replace(/[\u0000-\u0020\u007f]+/g, "");
  if (normalized.startsWith("//")) {
    return allowProtocolRelative ? null : "//";
  }
  const match = normalized.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (match?.[1]) {
    const scheme = match[1].toLowerCase();
    return allowedSchemes.has(scheme) ? null : scheme;
  }
  return null;
}

export interface ResolvedCssPolicy {
  limits: PureCssLimits;
  allowedProperties: ReadonlySet<string>;
  allowAtRules: ReadonlySet<string>;
  scope: string | null;
  allowUrls: boolean;
  allowedSchemes: ReadonlySet<string>;
  hostCheck: HostCheckFn | null;
  allowProtocolRelative: boolean;
  allowImportant: boolean;
  allowAttributeSelectors: boolean;
  allowIdSelectors: boolean;
  allowGlobalSelectors: boolean;
  allowCustomProperties: boolean;
  classPredicate: ((className: string) => boolean) | null;
}
