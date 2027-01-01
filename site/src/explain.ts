import { type PureCssReport, type PureHtmlReport, PureParseError } from "@samirdamle/pure-parser";

export interface RemovalNote {
  item: string;
  reason: string;
}

export interface FriendlyError {
  code: string;
  headline: string;
  message: string;
  tip: string;
  loc?: string;
}

export interface SnippetState {
  tab: "fn" | "html" | "css" | "ui";
  fn: { code: string; args: string; allowRandom: boolean; maxCodeLength?: string };
  html: {
    input: string;
    allowLinks: boolean;
    allowClasses: string;
    allowProtocolRelative: boolean;
    strict: boolean;
    maxCodeLength?: string;
  };
  css: {
    input: string;
    scope: string;
    allowUrls: boolean;
    allowImportant: boolean;
    allowCustomProperties: boolean;
    allowMedia: boolean;
    strict: boolean;
    maxCodeLength?: string;
  };
  ui: {
    html: string;
    css: string;
    fn: string;
    args: string;
    allowClasses: string;
    scope: string;
  };
}

function parseList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function quoteTemplate(text: string): string {
  const escaped = text.replaceAll("\\", "\\\\").replaceAll("`", "\\`").replaceAll("${", "\\${");
  return `\`${escaped}\``;
}

function describeHtmlTag(tag: string): string {
  const t = tag.toLowerCase();
  if (t === "script") return "Removed so untrusted code cannot run on your page.";
  if (t === "style") return "Removed so it cannot change styles outside this box.";
  if (t === "iframe" || t === "object" || t === "embed") {
    return "Removed so it cannot embed outside pages or plugins.";
  }
  if (t === "svg" || t === "math") {
    return "Removed because these tags often hide script-based attacks.";
  }
  if (t === "img") {
    return "Removed because images can trigger error handlers or track visitors.";
  }
  if (t === "form" || t === "input" || t === "button") {
    return "Removed to prevent fake login or phishing forms.";
  }
  return "Not on the safe formatting list, so we removed it.";
}

function describeHtmlAttribute(tag: string, attribute: string): string {
  const attr = attribute.toLowerCase();
  if (attr.startsWith("on")) {
    return "Event handler removed so clicks or load errors cannot run JavaScript.";
  }
  if (attr === "class") {
    return "Class name dropped because it is not on your allowClasses list.";
  }
  if (attr === "style") {
    return "Inline styles removed so untrusted markup cannot reshape your page.";
  }
  if (attr === "target") {
    return "Removed so links cannot control how tabs open without your approval.";
  }
  if (attr === "href" || attr === "src") {
    return `Unsafe or disallowed URL removed from <${tag}>.`;
  }
  return `Attribute is not allowed on <${tag}>, so we dropped it.`;
}

function describeHtmlScheme(scheme: string): string {
  const s = scheme.toLowerCase();
  if (s === "javascript" || s === "vbscript") {
    return "Link protocol blocked because clicking it runs code.";
  }
  if (s === "//") {
    return "Protocol-relative link blocked unless you opt in below.";
  }
  if (s === "data" || s === "file") {
    return "Link protocol blocked because it can open embedded or local content.";
  }
  return "Link protocol is not on the allowed list (https, mailto).";
}

export function explainHtmlReport(report: PureHtmlReport): RemovalNote[] {
  const notes: RemovalNote[] = [];
  for (const tag of report.removedTags) {
    notes.push({ item: `<${tag}>`, reason: describeHtmlTag(tag) });
  }
  const attrCounts = new Map<string, { tag: string; attribute: string; count: number }>();
  for (const entry of report.removedAttributes) {
    const key = `${entry.tag}\0${entry.attribute}`;
    const existing = attrCounts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      attrCounts.set(key, { tag: entry.tag, attribute: entry.attribute, count: 1 });
    }
  }
  for (const entry of attrCounts.values()) {
    const label =
      entry.count > 1
        ? `${entry.attribute} on <${entry.tag}> (×${entry.count})`
        : `${entry.attribute} on <${entry.tag}>`;
    notes.push({
      item: label,
      reason: describeHtmlAttribute(entry.tag, entry.attribute),
    });
  }
  for (const scheme of report.removedSchemes) {
    notes.push({
      item: scheme === "//" ? "// link" : `${scheme}: link`,
      reason: describeHtmlScheme(scheme),
    });
  }
  return notes;
}

function describeCssReason(property: string, rawReason: string): string {
  const p = property.toLowerCase();
  const r = rawReason.toLowerCase();
  if (
    p === "position" ||
    p === "inset" ||
    p === "top" ||
    p === "left" ||
    p === "right" ||
    p === "bottom"
  ) {
    return "Dropped so this style cannot pin itself over your whole app.";
  }
  if (p === "z-index") {
    return "Dropped so untrusted styles cannot float on top of your menus or modals.";
  }
  if (p === "pointer-events") {
    return "Dropped so it cannot block clicks on your real buttons.";
  }
  if (r.includes("!important")) {
    return "!important flag removed (the property itself stays) unless you opt in below.";
  }
  if (r.includes("expression")) {
    return "Dropped legacy CSS expression() because it was used to run scripts.";
  }
  if (r.includes("escape")) {
    return "Dropped because backslash escapes can hide blocked property names or functions.";
  }
  if (r.includes("url")) {
    return "Dropped because external url() calls can track users or load files.";
  }
  if (rawReason.trim().length > 0) {
    return `Dropped (${rawReason}).`;
  }
  return "Property is not on the safe presentation list.";
}

export function explainCssReport(report: PureCssReport): RemovalNote[] {
  const notes: RemovalNote[] = [];
  for (const atRule of report.removedAtRules) {
    const lower = atRule.toLowerCase();
    const reason =
      lower.includes("import") || lower.includes("font-face")
        ? "At-rule blocked so stylesheets cannot load outside files or trackers."
        : "At-rule blocked unless you explicitly allow it.";
    notes.push({ item: atRule, reason });
  }
  for (const selector of report.removedSelectors) {
    let reason = "Selector blocked so it cannot touch elements outside your scope.";
    if (selector.includes("[")) {
      reason = "Attribute selector blocked because it can read secret input values.";
    } else if (/^(html|body|:root|:host|\*)/i.test(selector.trim())) {
      reason = "Global selector blocked so it cannot restyle your entire page.";
    } else if (selector.includes(".")) {
      reason = "Class selector blocked because it is not on your allowClasses list.";
    }
    notes.push({ item: selector, reason });
  }
  const valueByProp = new Map<string, string>();
  for (const v of report.removedValues) {
    valueByProp.set(v.property.toLowerCase(), v.reason);
  }
  for (const prop of report.removedProperties) {
    const combinedReason = prop.reason || valueByProp.get(prop.property.toLowerCase()) || "";
    valueByProp.delete(prop.property.toLowerCase());
    notes.push({
      item: prop.property,
      reason: describeCssReason(prop.property, combinedReason),
    });
  }
  for (const [prop, reason] of valueByProp) {
    notes.push({ item: prop, reason: describeCssReason(prop, reason) });
  }
  return notes;
}

export function explainError(err: unknown): FriendlyError {
  if (err instanceof PureParseError) {
    let headline = "Stopped before running";
    let tip = "Edit the input or relax a setting below, then try again.";

    switch (err.code) {
      case "DISALLOWED_IDENTIFIER":
        headline = "Blocked global lookup";
        tip = "Pure functions cannot read globals like process, window, fetch, or globalThis.";
        break;
      case "DISALLOWED_CALL":
        headline = "Blocked unsafe function call";
        tip = err.message.includes("random")
          ? "Math.random() is off by default so outputs stay predictable. Turn on 'Allow Math.random()' to allow it."
          : "Only built-in pure helpers (like Math.round, map, filter, reduce) are allowed.";
        break;
      case "DISALLOWED_SYNTAX":
        headline = "Blocked unsupported syntax";
        tip = "Pass a single synchronous arrow function with no loops like while or for.";
        break;
      case "DISALLOWED_PROPERTY":
        headline = "Blocked dangerous property access";
        tip = "Prototype and constructor lookups are blocked so code cannot escape the sandbox.";
        break;
      case "UNSAFE_HTML":
        headline = "Strict mode flagged unsafe HTML";
        tip =
          "Strict mode throws instead of silently stripping. Turn off strict mode to clean and keep the safe parts.";
        break;
      case "UNSAFE_CSS":
        headline = "Strict mode flagged unsafe CSS";
        tip =
          "Strict mode throws instead of silently stripping. Turn off strict mode to keep the safe rules.";
        break;
      case "INPUT_TOO_LARGE":
        headline = "Input exceeded max length";
        tip = "Shorten the input text or raise the Max length option below.";
        break;
      default:
        break;
    }

    return {
      code: err.code,
      headline,
      message: err.message,
      tip,
      loc: err.loc ? `Line ${err.loc.line}, column ${err.loc.column}` : undefined,
    };
  }

  return {
    code: "ERROR",
    headline: "Something went wrong",
    message: err instanceof Error ? err.message : String(err),
    tip: "Double-check your input syntax and try again.",
  };
}

function parsePositiveInt(raw: string | undefined, defaultValue: number): number | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num <= 0 || num === defaultValue) return undefined;
  return num;
}

export function buildCodeSnippet(s: SnippetState): string {
  if (s.tab === "fn") {
    const opts: string[] = [];
    if (s.fn.allowRandom) opts.push("  allowRandom: true,");
    const maxCode = parsePositiveInt(s.fn.maxCodeLength, 10_000);
    if (maxCode !== undefined) opts.push(`  limits: { maxCodeLength: ${maxCode} },`);
    const optArg = opts.length ? `,\n{\n${opts.join("\n")}\n}` : "";
    const argsText = s.fn.args.trim() || "[]";
    let spreadArgs = "";
    try {
      const parsed = JSON.parse(argsText) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        spreadArgs = parsed.map((v) => JSON.stringify(v)).join(", ");
      }
    } catch {
      spreadArgs = "...args";
    }
    return `import { pureParseFn } from "@samirdamle/pure-parser/fn";

const fn = pureParseFn(${quoteTemplate(s.fn.code.trim())}${optArg});
const result = fn(${spreadArgs});
console.log(result);`;
  }

  if (s.tab === "html") {
    const opts: string[] = [];
    if (s.html.allowLinks) opts.push("  allowLinks: true,");
    const classes = parseList(s.html.allowClasses);
    if (classes.length) opts.push(`  allowClasses: ${JSON.stringify(classes)},`);
    if (s.html.allowProtocolRelative) opts.push("  allowProtocolRelative: true,");
    if (s.html.strict) opts.push("  strict: true,");
    const maxLen = parsePositiveInt(s.html.maxCodeLength, 200_000);
    if (maxLen !== undefined) opts.push(`  limits: { maxCodeLength: ${maxLen} },`);
    const optArg = opts.length ? `,\n{\n${opts.join("\n")}\n}` : "";
    return `import { pureParseHtml } from "@samirdamle/pure-parser/html";

const safeHtml = pureParseHtml(${quoteTemplate(s.html.input.trim())}${optArg});
console.log(safeHtml);`;
  }

  if (s.tab === "css") {
    const opts: string[] = [];
    if (s.css.scope.trim()) opts.push(`  scope: ${JSON.stringify(s.css.scope.trim())},`);
    if (s.css.allowMedia) opts.push(`  allowAtRules: ["media"],`);
    if (s.css.allowUrls) opts.push("  allowUrls: true,");
    if (s.css.allowImportant) opts.push("  allowImportant: true,");
    if (s.css.allowCustomProperties) opts.push("  allowCustomProperties: true,");
    if (s.css.strict) opts.push("  strict: true,");
    const maxCode = parsePositiveInt(s.css.maxCodeLength, 50_000);
    if (maxCode !== undefined) opts.push(`  limits: { maxCodeLength: ${maxCode} },`);
    const optArg = opts.length ? `,\n{\n${opts.join("\n")}\n}` : "";
    return `import { pureParseCss } from "@samirdamle/pure-parser/css";

const safeCss = pureParseCss(${quoteTemplate(s.css.input.trim())}${optArg});
console.log(safeCss);`;
  }

  const classes = parseList(s.ui.allowClasses);
  const opts: string[] = [];
  if (classes.length) opts.push(`  allowClasses: ${JSON.stringify(classes)},`);
  if (s.ui.scope.trim()) opts.push(`  scope: ${JSON.stringify(s.ui.scope.trim())},`);
  const optArg = opts.length ? `,\n  {\n${opts.map((o) => `  ${o}`).join("\n")}\n  }` : "";
  return `import { pureParseUi } from "@samirdamle/pure-parser";

const { html, css, fn } = pureParseUi(
  {
    html: ${quoteTemplate(s.ui.html.trim())},
    css: ${quoteTemplate(s.ui.css.trim())},
    fn: ${quoteTemplate(s.ui.fn.trim())},
  }${optArg}
);`;
}
