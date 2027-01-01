import { Parser } from "htmlparser2";
import sanitizeHtml from "sanitize-html";
import {
  PureParseError,
  type PureParseErrorCode,
  type PureParseResult,
  runSafe,
  type SourceLocation,
} from "./errors";
import { compileHostAllowlist } from "./url-hosts";

export type ClassAllowlist =
  boolean | readonly string[] | RegExp | ((className: string, tag: string) => boolean);

export interface PureHtmlLimits {
  /** Maximum input HTML length in UTF-16 code units (default: 200_000) */
  maxCodeLength: number;
  /** Maximum element nesting depth (default: 32) */
  maxDepth: number;
  /** Maximum total opening elements parsed (default: 1_000) */
  maxNodes: number;
}

export const DEFAULT_PURE_HTML_LIMITS: Readonly<PureHtmlLimits> = Object.freeze({
  maxCodeLength: 200_000,
  maxDepth: 32,
  maxNodes: 1_000,
});

export interface PureHtmlOptions {
  /** Override the default list of safe presentation tags */
  allowedTags?: string[];
  /** Allow <a> tags restricted to allowedSchemes with hardened rel (default: false) */
  allowLinks?: boolean;
  /** Control allowed CSS class names on elements (default: false) */
  allowClasses?: ClassAllowlist;
  /** Allowed URL schemes for links (default: ["https", "mailto"]) */
  allowedSchemes?: string[];
  /** Optional hostname allowlist for network URLs (e.g. ["example.com", "*.cdn.example.com"]) */
  allowedHosts?: readonly string[];
  /** Allow protocol-relative URLs like //example.com (default: false) */
  allowProtocolRelative?: boolean;
  /** Explicitly opt in to inherently unsafe tags in allowedTags (default: false) */
  allowUnsafeTags?: boolean;
  /** Resource limits for HTML sanitization */
  limits?: Partial<PureHtmlLimits>;
  /** Throw PureParseError if disallowed tags, attributes, or URL schemes are found (default: false) */
  strict?: boolean;
}

export interface PureHtmlReport {
  html: string;
  removedTags: string[];
  removedAttributes: Array<{ tag: string; attribute: string }>;
  removedSchemes: string[];
  changed: boolean;
}

export const PRESENTATION_TAGS: readonly string[] = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "br",
  "hr",
  "div",
  "span",
  "b",
  "i",
  "strong",
  "em",
  "u",
  "s",
  "code",
  "pre",
  "blockquote",
  "ul",
  "ol",
  "li",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
];

export const INHERENTLY_UNSAFE_TAGS: ReadonlySet<string> = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "applet",
  "svg",
  "math",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "link",
  "meta",
  "base",
  "noscript",
  "template",
]);

const UNSAFE_SCHEMES: ReadonlySet<string> = new Set(["javascript", "vbscript", "data", "file"]);

const URL_ATTRIBUTES: ReadonlySet<string> = new Set([
  "href",
  "src",
  "action",
  "formaction",
  "xlink:href",
]);

const VOID_HTML_TAGS: ReadonlySet<string> = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const DEFAULT_ALLOWED_SCHEMES = ["https", "mailto"];
const LINK_REL = "noopener noreferrer nofollow";

function resolveHtmlLimits(partial?: Partial<PureHtmlLimits>): PureHtmlLimits {
  const limits: PureHtmlLimits = {
    maxCodeLength: partial?.maxCodeLength ?? DEFAULT_PURE_HTML_LIMITS.maxCodeLength,
    maxDepth: partial?.maxDepth ?? DEFAULT_PURE_HTML_LIMITS.maxDepth,
    maxNodes: partial?.maxNodes ?? DEFAULT_PURE_HTML_LIMITS.maxNodes,
  };

  for (const [name, value] of Object.entries(limits)) {
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
      throw new PureParseError(`Limit '${name}' must be a positive integer`, "UNSAFE_CONFIG");
    }
  }

  return limits;
}

function buildClassPredicate(
  allowClasses: ClassAllowlist | undefined,
): ((className: string, tag: string) => boolean) | null {
  if (!allowClasses) {
    return null;
  }
  if (allowClasses === true) {
    return () => true;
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

function normalizeUrlForSchemeCheck(rawUrl: string): string {
  // Strip ASCII whitespace and control characters that browsers ignore before scheme parsing
  return rawUrl.replace(/[\u0000-\u0020\u007f]+/g, "");
}

function detectDisallowedScheme(
  rawUrl: string,
  allowedSchemes: ReadonlySet<string>,
  allowProtocolRelative: boolean,
): string | null {
  const normalized = normalizeUrlForSchemeCheck(rawUrl);
  if (normalized.startsWith("//")) {
    return allowProtocolRelative ? null : "//";
  }

  const schemeMatch = normalized.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch?.[1]) {
    const scheme = schemeMatch[1].toLowerCase();
    return allowedSchemes.has(scheme) ? null : scheme;
  }

  return null;
}

function resolveHtmlPolicy(options: PureHtmlOptions) {
  const limits = resolveHtmlLimits(options.limits);

  const allowLinks = Boolean(options.allowLinks);
  const allowUnsafeTags = Boolean(options.allowUnsafeTags);
  const allowProtocolRelative = Boolean(options.allowProtocolRelative);

  const rawTags =
    options.allowedTags ?? (allowLinks ? [...PRESENTATION_TAGS, "a"] : [...PRESENTATION_TAGS]);
  const tags = Array.from(new Set(rawTags.map((tag) => tag.toLowerCase())));

  if (!allowUnsafeTags) {
    for (const tag of tags) {
      if (INHERENTLY_UNSAFE_TAGS.has(tag)) {
        throw new PureParseError(
          `Tag '<${tag}>' is inherently unsafe. Set allowUnsafeTags: true to opt in`,
          "UNSAFE_CONFIG",
        );
      }
    }
  }

  const schemes = Array.from(
    new Set((options.allowedSchemes ?? DEFAULT_ALLOWED_SCHEMES).map((s) => s.toLowerCase())),
  );
  for (const scheme of schemes) {
    if (UNSAFE_SCHEMES.has(scheme)) {
      throw new PureParseError(
        `URL scheme '${scheme}:' is unsafe and cannot be allowed`,
        "UNSAFE_CONFIG",
      );
    }
  }

  const classPredicate = buildClassPredicate(options.allowClasses);
  const hostCheck = compileHostAllowlist(options.allowedHosts);
  const allowedTagSet = new Set(tags);
  const allowedSchemeSet = new Set(schemes);

  return {
    limits,
    allowLinks,
    allowUnsafeTags,
    allowProtocolRelative,
    tags,
    allowedTagSet,
    schemes,
    allowedSchemeSet,
    classPredicate,
    hostCheck,
  };
}

function filterClasses(
  rawValue: string | undefined,
  tagName: string,
  classPredicate: ((className: string, tag: string) => boolean) | null,
): { kept: string | undefined; droppedAny: boolean } {
  if (!rawValue || !classPredicate) {
    return { kept: undefined, droppedAny: Boolean(rawValue) };
  }
  const tokens = rawValue.split(/\s+/).filter(Boolean);
  const allowedTokens: string[] = [];
  let droppedAny = false;

  for (const token of tokens) {
    if (classPredicate(token, tagName)) {
      allowedTokens.push(token);
    } else {
      droppedAny = true;
    }
  }

  return {
    kept: allowedTokens.length > 0 ? allowedTokens.join(" ") : undefined,
    droppedAny,
  };
}

export function pureInspectHtml(dirtyHtml: string, options: PureHtmlOptions = {}): PureHtmlReport {
  if (typeof dirtyHtml !== "string") {
    throw new PureParseError("HTML input must be a string", "INVALID_INPUT");
  }

  const policy = resolveHtmlPolicy(options);
  if (dirtyHtml.length > policy.limits.maxCodeLength) {
    throw new PureParseError(
      `HTML input length ${dirtyHtml.length} exceeds limit (${policy.limits.maxCodeLength})`,
      "INPUT_TOO_LARGE",
    );
  }

  const removedTags: string[] = [];
  const removedAttributes: Array<{ tag: string; attribute: string }> = [];
  const removedSchemes: string[] = [];
  let nodeCount = 0;
  let currentDepth = 0;

  const parser = new Parser(
    {
      onopentag(rawName, attribs) {
        const tag = rawName.toLowerCase();
        nodeCount += 1;
        if (nodeCount > policy.limits.maxNodes) {
          throw new PureParseError(
            `HTML element count ${nodeCount} exceeds limit (${policy.limits.maxNodes})`,
            "RESOURCE_LIMIT",
          );
        }
        const nextDepth = currentDepth + 1;
        if (nextDepth > policy.limits.maxDepth) {
          throw new PureParseError(
            `HTML nesting depth ${nextDepth} exceeds limit (${policy.limits.maxDepth})`,
            "RESOURCE_LIMIT",
          );
        }
        if (!VOID_HTML_TAGS.has(tag)) {
          currentDepth = nextDepth;
        }

        if (!policy.allowedTagSet.has(tag)) {
          removedTags.push(tag);
          for (const [rawAttr, attrVal] of Object.entries(attribs)) {
            const attr = rawAttr.toLowerCase();
            if (URL_ATTRIBUTES.has(attr)) {
              const badScheme = detectDisallowedScheme(
                attrVal,
                policy.allowedSchemeSet,
                policy.allowProtocolRelative,
              );
              if (badScheme) {
                removedSchemes.push(badScheme);
              }
            }
          }
          return;
        }

        for (const [rawAttr, attrVal] of Object.entries(attribs)) {
          const attr = rawAttr.toLowerCase();
          if (attr === "class") {
            const { droppedAny } = filterClasses(attrVal, tag, policy.classPredicate);
            if (droppedAny) {
              removedAttributes.push({ tag, attribute: "class" });
            }
            continue;
          }

          if (tag === "a" && policy.allowLinks) {
            if (attr === "href") {
              const badScheme = detectDisallowedScheme(
                attrVal,
                policy.allowedSchemeSet,
                policy.allowProtocolRelative,
              );
              if (badScheme) {
                removedSchemes.push(badScheme);
                removedAttributes.push({ tag, attribute: attr });
              } else if (policy.hostCheck) {
                const badHost = policy.hostCheck(normalizeUrlForSchemeCheck(attrVal));
                if (badHost) {
                  removedSchemes.push(`host:${badHost}`);
                  removedAttributes.push({ tag, attribute: attr });
                }
              }
              continue;
            }
            if (attr === "title" || attr === "rel") {
              continue;
            }
          }

          if (URL_ATTRIBUTES.has(attr)) {
            const badScheme = detectDisallowedScheme(
              attrVal,
              policy.allowedSchemeSet,
              policy.allowProtocolRelative,
            );
            if (badScheme) {
              removedSchemes.push(badScheme);
            }
          }
          removedAttributes.push({ tag, attribute: attr });
        }
      },
      onclosetag(rawName) {
        const tag = rawName.toLowerCase();
        if (!VOID_HTML_TAGS.has(tag) && currentDepth > 0) {
          currentDepth -= 1;
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.write(dirtyHtml);
  parser.end();

  const applyClassFilter = (
    tagName: string,
    attribs: sanitizeHtml.Attributes,
  ): sanitizeHtml.Attributes => {
    if (!("class" in attribs)) {
      return attribs;
    }
    const { kept } = filterClasses(attribs.class, tagName, policy.classPredicate);
    if (kept === undefined) {
      delete attribs.class;
    } else {
      attribs.class = kept;
    }
    return attribs;
  };

  const transformTags: Record<string, sanitizeHtml.Transformer> = {
    "*": (tagName, attribs) => ({
      tagName,
      attribs: applyClassFilter(tagName, { ...attribs }),
    }),
  };

  if (policy.allowLinks) {
    transformTags.a = (tagName, attribs) => {
      const nextAttribs = applyClassFilter(tagName, { ...attribs });
      if (
        typeof nextAttribs.href === "string" &&
        detectDisallowedScheme(
          nextAttribs.href,
          policy.allowedSchemeSet,
          policy.allowProtocolRelative,
        ) === null &&
        (!policy.hostCheck ||
          policy.hostCheck(normalizeUrlForSchemeCheck(nextAttribs.href)) === null)
      ) {
        nextAttribs.rel = LINK_REL;
      } else {
        delete nextAttribs.href;
        delete nextAttribs.rel;
      }
      return { tagName, attribs: nextAttribs };
    };
  }

  const allowedAttributes: Record<string, string[]> = {};
  if (policy.classPredicate) {
    allowedAttributes["*"] = ["class"];
  }
  if (policy.allowLinks) {
    allowedAttributes.a = policy.classPredicate
      ? ["href", "title", "rel", "class"]
      : ["href", "title", "rel"];
  }

  const html = sanitizeHtml(dirtyHtml, {
    allowedTags: policy.tags,
    allowedAttributes,
    allowedSchemes: policy.schemes,
    allowProtocolRelative: policy.allowProtocolRelative,
    allowVulnerableTags: policy.allowUnsafeTags,
    disallowedTagsMode: "discard",
    transformTags,
  });

  const changed =
    removedTags.length > 0 || removedAttributes.length > 0 || removedSchemes.length > 0;

  return {
    html,
    removedTags,
    removedAttributes,
    removedSchemes,
    changed,
  };
}

export function createDomPurifyConfig(
  options: Pick<
    PureHtmlOptions,
    "allowedTags" | "allowLinks" | "allowClasses" | "allowedSchemes" | "allowUnsafeTags"
  > = {},
): {
  ALLOWED_TAGS: string[];
  ALLOWED_ATTR: string[];
  FORBID_TAGS: string[];
  ALLOW_UNKNOWN_PROTOCOLS: false;
  ALLOW_DATA_ATTR: false;
  ALLOWED_URI_REGEXP: RegExp;
} {
  const policy = resolveHtmlPolicy(options);
  const attrs: string[] = [];
  if (policy.classPredicate) {
    attrs.push("class");
  }
  if (policy.allowLinks) {
    attrs.push("href", "title", "rel");
  }
  const escapedSchemes = policy.schemes.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const uriPattern =
    escapedSchemes.length > 0
      ? new RegExp(`^(?:(?:${escapedSchemes.join("|")}):|/(?!/)|#|\\?|\\./|\\.\\./)`, "i")
      : /^(?:\/(?!\/)|#|\?|\.\/|\.\.\/)/i;

  return {
    ALLOWED_TAGS: [...policy.tags],
    ALLOWED_ATTR: attrs,
    FORBID_TAGS: Array.from(INHERENTLY_UNSAFE_TAGS).filter((t) => !policy.allowedTagSet.has(t)),
    ALLOW_UNKNOWN_PROTOCOLS: false,
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: uriPattern,
  };
}

export function pureParseHtml(dirtyHtml: string, options: PureHtmlOptions = {}): string {
  const report = pureInspectHtml(dirtyHtml, options);
  if (options.strict && report.changed) {
    throw new PureParseError(
      "HTML input contained disallowed tags, attributes, or unsafe URL schemes",
      "UNSAFE_HTML",
    );
  }
  return report.html;
}

export type { PureParseErrorCode, PureParseResult, SourceLocation };
export { PureParseError };

export function safePureParseHtml(
  dirtyHtml: string,
  options: PureHtmlOptions = {},
): PureParseResult<string> {
  return runSafe(() => pureParseHtml(dirtyHtml, options));
}

export type HtmlPolicyPresetName = "strict" | "markdown" | "card" | "email";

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

export const HTML_POLICY_PRESETS: Readonly<
  Record<HtmlPolicyPresetName, Readonly<PureHtmlOptions>>
> = Object.freeze({
  strict: Object.freeze({
    allowLinks: false,
    allowClasses: false,
    strict: true,
  }),
  markdown: Object.freeze({
    allowLinks: true,
    allowClasses: false,
    allowProtocolRelative: false,
    allowedSchemes: ["https", "mailto"],
  }),
  card: Object.freeze({
    allowLinks: true,
    allowClasses: CARD_SAFE_CLASSES,
    allowProtocolRelative: false,
    allowedSchemes: ["https", "mailto"],
  }),
  email: Object.freeze({
    allowLinks: true,
    allowClasses: false,
    allowProtocolRelative: false,
    allowedSchemes: ["https", "mailto"],
  }),
});

export function createHtmlPolicy(
  preset: HtmlPolicyPresetName,
  overrides: PureHtmlOptions = {},
): PureHtmlOptions {
  return {
    ...HTML_POLICY_PRESETS[preset],
    ...overrides,
  };
}
