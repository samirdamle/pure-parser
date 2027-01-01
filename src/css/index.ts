import postcss, { type AtRule, type ChildNode, type Container, type Rule } from "postcss";
import {
  PureParseError,
  type PureParseErrorCode,
  type PureParseResult,
  runSafe,
  type SourceLocation,
} from "../errors";
import { compileHostAllowlist } from "../url-hosts";
import {
  buildCssClassPredicate,
  type CssClassAllowlist,
  FORBIDDEN_AT_RULES,
  PRESENTATION_CSS_PROPERTIES,
  type PureCssAtRule,
  type PureCssLimits,
  type ResolvedCssPolicy,
  resolveCssLimits,
  SUPPORTED_AT_RULES,
  UNSAFE_CSS_SCHEMES,
} from "./policy";
import { sanitizeSelectorList, validateScopeSelector } from "./selector";
import { sanitizeDeclarationValue, validateCssFunctions } from "./value";

export interface PureCssOptions {
  /** Override allowed CSS property names (default: PRESENTATION_CSS_PROPERTIES) */
  allowedProperties?: string[];
  /** Allowed at-rules (default: [] — none allowed) */
  allowAtRules?: PureCssAtRule[];
  /** Optional container selector prefix (e.g. ".pp-card") to prevent host-page bleed */
  scope?: string;
  /** Allow https:// URLs inside url() (default: false) */
  allowUrls?: boolean;
  /** Allowed URL schemes when allowUrls is true (default: ["https"]) */
  allowedSchemes?: string[];
  /** Optional hostname allowlist for url() values when allowUrls is true */
  allowedHosts?: readonly string[];
  /** Allow protocol-relative URLs when allowUrls is true (default: false) */
  allowProtocolRelative?: boolean;
  /** Allow !important declarations (default: false) */
  allowImportant?: boolean;
  /** Allow attribute selectors such as [type="text"] (default: false) */
  allowAttributeSelectors?: boolean;
  /** Allow ID selectors such as #header (default: false) */
  allowIdSelectors?: boolean;
  /** Allow global selectors (*, html, body, :root, :host) (default: false) */
  allowGlobalSelectors?: boolean;
  /** Allow CSS custom properties (--*) and var() (default: false) */
  allowCustomProperties?: boolean;
  /** Optional class allowlist or filter for class selectors */
  allowClasses?: CssClassAllowlist;
  /** Override DoS resource limits */
  limits?: Partial<PureCssLimits>;
  /** Throw PureParseError(code: "UNSAFE_CSS") when disallowed CSS is found (default: false) */
  strict?: boolean;
}

export interface PureCssRemovedProperty {
  selector: string;
  property: string;
  reason: string;
}

export interface PureCssReport {
  css: string;
  removedAtRules: string[];
  removedSelectors: string[];
  removedProperties: PureCssRemovedProperty[];
  removedValues: Array<{ property: string; reason: string }>;
  changed: boolean;
}

export { DEFAULT_PURE_CSS_LIMITS, PRESENTATION_CSS_PROPERTIES } from "./policy";
export type { CssClassAllowlist, PureCssAtRule, PureCssLimits };

const DEFAULT_ALLOWED_SCHEMES = ["https"];

function resolveCssPolicy(options: PureCssOptions): ResolvedCssPolicy {
  const limits = resolveCssLimits(options.limits);
  const allowAtRules = new Set<string>();
  for (const name of options.allowAtRules ?? []) {
    const normalized = name.toLowerCase();
    if (FORBIDDEN_AT_RULES.has(normalized) || !SUPPORTED_AT_RULES.has(normalized)) {
      throw new PureParseError(`At-rule '@${normalized}' cannot be allowed`, "UNSAFE_CONFIG");
    }
    allowAtRules.add(normalized);
  }

  const allowedSchemes = new Set<string>();
  for (const scheme of options.allowedSchemes ?? DEFAULT_ALLOWED_SCHEMES) {
    const normalized = scheme.toLowerCase();
    if (UNSAFE_CSS_SCHEMES.has(normalized)) {
      throw new PureParseError(
        `URL scheme '${normalized}:' is unsafe and cannot be allowed`,
        "UNSAFE_CONFIG",
      );
    }
    allowedSchemes.add(normalized);
  }

  const allowedProperties = new Set<string>(
    (options.allowedProperties ?? PRESENTATION_CSS_PROPERTIES).map((p) => p.toLowerCase()),
  );

  const scope = options.scope !== undefined ? validateScopeSelector(options.scope) : null;

  return {
    limits,
    allowedProperties,
    allowAtRules,
    scope,
    allowUrls: Boolean(options.allowUrls),
    allowedSchemes,
    hostCheck: compileHostAllowlist(options.allowedHosts),
    allowProtocolRelative: Boolean(options.allowProtocolRelative),
    allowImportant: Boolean(options.allowImportant),
    allowAttributeSelectors: Boolean(options.allowAttributeSelectors),
    allowIdSelectors: Boolean(options.allowIdSelectors),
    allowGlobalSelectors: Boolean(options.allowGlobalSelectors),
    allowCustomProperties: Boolean(options.allowCustomProperties),
    classPredicate: buildCssClassPredicate(options.allowClasses),
  };
}

interface SanitizeCounters {
  rules: number;
  declarations: number;
}

function isPropertyAllowed(prop: string, policy: ResolvedCssPolicy): boolean {
  if (prop.startsWith("--")) {
    return policy.allowCustomProperties;
  }
  return policy.allowedProperties.has(prop);
}

function processRule(
  node: Rule,
  policy: ResolvedCssPolicy,
  counters: SanitizeCounters,
  report: Omit<PureCssReport, "css" | "changed">,
  insideKeyframes: boolean,
): Rule | null {
  counters.rules += 1;
  if (counters.rules > policy.limits.maxRules) {
    throw new PureParseError(
      `CSS rule count exceeds limit (${policy.limits.maxRules})`,
      "RESOURCE_LIMIT",
    );
  }

  let keptSelectors: string[];
  if (insideKeyframes) {
    const frameParts = node.selector
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s === "from" || s === "to" || /^(100|[1-9]?\d(\.\d+)?)%$/.test(s));
    if (frameParts.length === 0) {
      report.removedSelectors.push(node.selector);
      return null;
    }
    keptSelectors = frameParts;
  } else {
    const { kept, removed } = sanitizeSelectorList(node.selector, policy);
    report.removedSelectors.push(...removed);
    if (kept.length === 0) {
      return null;
    }
    keptSelectors = kept;
  }

  const nextRule = postcss.rule({ selector: keptSelectors.join(", ") });
  for (const child of node.nodes) {
    if (child.type !== "decl") {
      continue;
    }
    counters.declarations += 1;
    if (counters.declarations > policy.limits.maxDeclarations) {
      throw new PureParseError(
        `CSS declaration count exceeds limit (${policy.limits.maxDeclarations})`,
        "RESOURCE_LIMIT",
      );
    }

    const prop = child.prop.toLowerCase();
    if (!isPropertyAllowed(prop, policy)) {
      report.removedProperties.push({
        selector: node.selector,
        property: prop,
        reason: "disallowed property",
      });
      continue;
    }

    const sanitized = sanitizeDeclarationValue(prop, child.value, Boolean(child.important), policy);
    if (sanitized.value === null) {
      report.removedProperties.push({
        selector: node.selector,
        property: prop,
        reason: sanitized.reasons.join("; "),
      });
      for (const reason of sanitized.reasons) {
        report.removedValues.push({ property: prop, reason });
      }
      continue;
    }

    for (const reason of sanitized.reasons) {
      report.removedValues.push({ property: prop, reason });
    }
    nextRule.append(
      postcss.decl({
        prop,
        value: sanitized.value,
        important: sanitized.important,
      }),
    );
  }

  return nextRule.nodes.length > 0 ? nextRule : null;
}

function processContainer(
  source: Container<ChildNode>,
  target: Container<ChildNode>,
  policy: ResolvedCssPolicy,
  counters: SanitizeCounters,
  report: Omit<PureCssReport, "css" | "changed">,
  depth: number,
  insideKeyframes: boolean,
): void {
  if (!source.nodes) {
    return;
  }

  for (const child of source.nodes) {
    if (child.type === "comment") {
      continue;
    }
    if (child.type === "rule") {
      const sanitized = processRule(child, policy, counters, report, insideKeyframes);
      if (sanitized) {
        target.append(sanitized);
      }
      continue;
    }
    if (child.type === "atrule") {
      counters.rules += 1;
      if (counters.rules > policy.limits.maxRules) {
        throw new PureParseError(
          `CSS rule count exceeds limit (${policy.limits.maxRules})`,
          "RESOURCE_LIMIT",
        );
      }
      const nextDepth = depth + 1;
      if (nextDepth > policy.limits.maxNestingDepth) {
        throw new PureParseError(
          `CSS nesting depth exceeds limit (${policy.limits.maxNestingDepth})`,
          "RESOURCE_LIMIT",
        );
      }
      const atName = child.name.toLowerCase();
      if (!policy.allowAtRules.has(atName) || FORBIDDEN_AT_RULES.has(atName)) {
        report.removedAtRules.push(`@${atName}`);
        continue;
      }
      const paramError = validateCssFunctions(child.params, policy);
      if (paramError) {
        report.removedAtRules.push(`@${atName}`);
        report.removedValues.push({ property: `@${atName}`, reason: paramError });
        continue;
      }
      const nextAtRule: AtRule = postcss.atRule({ name: atName, params: child.params.trim() });
      processContainer(
        child,
        nextAtRule,
        policy,
        counters,
        report,
        nextDepth,
        atName === "keyframes",
      );
      if (nextAtRule.nodes && nextAtRule.nodes.length > 0) {
        target.append(nextAtRule);
      }
    }
  }
}

export function pureInspectCss(dirtyCss: string, options: PureCssOptions = {}): PureCssReport {
  if (typeof dirtyCss !== "string") {
    throw new PureParseError("CSS input must be a string", "INVALID_INPUT");
  }

  const policy = resolveCssPolicy(options);
  if (dirtyCss.length > policy.limits.maxCodeLength) {
    throw new PureParseError(
      `CSS input length ${dirtyCss.length} exceeds limit (${policy.limits.maxCodeLength})`,
      "INPUT_TOO_LARGE",
    );
  }

  let parsed: ReturnType<typeof postcss.parse>;
  try {
    parsed = postcss.parse(dirtyCss, { from: undefined });
  } catch (err) {
    const syntaxErr = err as Error & { line?: number; column?: number };
    const loc =
      typeof syntaxErr.line === "number" && typeof syntaxErr.column === "number"
        ? { line: syntaxErr.line, column: syntaxErr.column }
        : undefined;
    throw new PureParseError(`CSS syntax error: ${syntaxErr.message}`, "SYNTAX_ERROR", loc);
  }

  const report: Omit<PureCssReport, "css" | "changed"> = {
    removedAtRules: [],
    removedSelectors: [],
    removedProperties: [],
    removedValues: [],
  };
  const counters: SanitizeCounters = { rules: 0, declarations: 0 };
  const output = postcss.root();

  processContainer(parsed, output, policy, counters, report, 0, false);

  const css = output.toString();
  if (css.length > policy.limits.maxOutputLength) {
    throw new PureParseError(
      `CSS output length ${css.length} exceeds limit (${policy.limits.maxOutputLength})`,
      "RESOURCE_LIMIT",
    );
  }
  const changed =
    report.removedAtRules.length > 0 ||
    report.removedSelectors.length > 0 ||
    report.removedProperties.length > 0 ||
    report.removedValues.length > 0;

  return {
    css,
    ...report,
    changed,
  };
}

export function pureParseCss(dirtyCss: string, options: PureCssOptions = {}): string {
  const report = pureInspectCss(dirtyCss, options);
  if (options.strict && report.changed) {
    throw new PureParseError(
      "CSS input contained disallowed at-rules, selectors, properties, or values",
      "UNSAFE_CSS",
    );
  }
  return report.css;
}

export type { PureParseErrorCode, PureParseResult, SourceLocation };
export { PureParseError };

export function safePureParseCss(
  dirtyCss: string,
  options: PureCssOptions = {},
): PureParseResult<string> {
  return runSafe(() => pureParseCss(dirtyCss, options));
}

export function pureParseStyleSheet(dirtyCss: string, options: PureCssOptions = {}): CSSStyleSheet {
  const safeCss = pureParseCss(dirtyCss, options);
  if (
    typeof CSSStyleSheet !== "function" ||
    typeof CSSStyleSheet.prototype?.replaceSync !== "function"
  ) {
    throw new PureParseError("CSSStyleSheet API is not available in this runtime", "UNSAFE_CONFIG");
  }
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(safeCss);
  return sheet;
}

export type CssPolicyPresetName = "strict" | "card" | "email";

const CARD_SAFE_CLASSES = [
  "card",
  "badge",
  "title",
  "body",
  "muted",
  "button",
  "grid",
  "stack",
] as const;

export const CSS_POLICY_PRESETS: Readonly<Record<CssPolicyPresetName, Readonly<PureCssOptions>>> =
  Object.freeze({
    strict: Object.freeze({
      strict: true,
      allowUrls: false,
      allowImportant: false,
      allowCustomProperties: false,
      allowAtRules: [],
    }),
    card: Object.freeze({
      scope: ".pp-card",
      allowUrls: false,
      allowImportant: false,
      allowCustomProperties: false,
      allowAtRules: ["media"] as PureCssAtRule[],
      allowClasses: CARD_SAFE_CLASSES,
    }),
    email: Object.freeze({
      allowUrls: false,
      allowImportant: false,
      allowCustomProperties: false,
      allowAtRules: [],
      allowGlobalSelectors: false,
      allowIdSelectors: false,
      allowAttributeSelectors: false,
    }),
  });

export function createCssPolicy(
  preset: CssPolicyPresetName,
  overrides: PureCssOptions = {},
): PureCssOptions {
  return {
    ...CSS_POLICY_PRESETS[preset],
    ...overrides,
  };
}
