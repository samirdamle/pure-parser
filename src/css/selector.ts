import { PureParseError } from "../errors";
import {
  decodeCssEscapes,
  GLOBAL_SELECTORS,
  type ResolvedCssPolicy,
  SAFE_PSEUDO_CLASSES,
  SAFE_PSEUDO_ELEMENTS,
} from "./policy";

export function splitSelectorList(raw: string): string[] {
  const parts: string[] = [];
  let current = "";
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: string | null = null;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (quote) {
      current += ch;
      if (ch === "\\" && i + 1 < raw.length) {
        current += raw[i + 1]!;
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "(") {
      parenDepth += 1;
    } else if (ch === ")" && parenDepth > 0) {
      parenDepth -= 1;
    } else if (ch === "[") {
      bracketDepth += 1;
    } else if (ch === "]" && bracketDepth > 0) {
      bracketDepth -= 1;
    } else if (ch === "," && parenDepth === 0 && bracketDepth === 0) {
      if (current.trim()) {
        parts.push(current.trim());
      }
      current = "";
      continue;
    }
    current += ch;
  }

  if (current.trim()) {
    parts.push(current.trim());
  }

  return parts;
}

export function validateScopeSelector(scope: string): string {
  const trimmed = scope.trim();
  if (!trimmed) {
    throw new PureParseError("Option 'scope' cannot be empty", "UNSAFE_CONFIG");
  }
  if (/[,;{}\\]|\/\*/.test(trimmed)) {
    throw new PureParseError(
      "Option 'scope' must be a single safe selector without commas, braces, or escapes",
      "UNSAFE_CONFIG",
    );
  }
  // Each repeat must start with whitespace or "." / "#" (disjoint from identifier chars) to prevent ReDoS.
  if (!/^[.#]?[a-zA-Z0-9_-]+(?:(?:\s+[.#]?|[.#])[a-zA-Z0-9_-]+)*$/.test(trimmed)) {
    throw new PureParseError(
      `Option 'scope' contains disallowed selector syntax: '${trimmed}'`,
      "UNSAFE_CONFIG",
    );
  }
  return trimmed;
}

function isSingleSelectorSafe(selector: string, policy: ResolvedCssPolicy): boolean {
  if (selector.includes("\\")) {
    return false;
  }

  const decoded = decodeCssEscapes(selector).trim();
  if (!decoded) {
    return false;
  }

  if (!policy.allowAttributeSelectors && decoded.includes("[")) {
    return false;
  }

  if (!policy.allowIdSelectors && /#[a-zA-Z0-9_-]/.test(decoded)) {
    return false;
  }

  if (/(?:url|expression)\s*\(/i.test(decoded)) {
    return false;
  }

  if (policy.classPredicate) {
    const classMatches = decoded.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g);
    for (const match of classMatches) {
      const cls = match[1];
      if (cls && !policy.classPredicate(cls)) {
        return false;
      }
    }
  }

  // Validate pseudo-elements (::name)
  const pseudoElements = decoded.matchAll(/::([a-zA-Z-]+)/g);
  for (const match of pseudoElements) {
    const name = match[1]?.toLowerCase();
    if (!name || !SAFE_PSEUDO_ELEMENTS.has(name)) {
      return false;
    }
  }

  // Validate pseudo-classes (:name or :name(...)) without matching ::pseudo-element
  const pseudoClasses = decoded.matchAll(/(?<!:):([a-zA-Z-]+)(\([^)]*\))?/g);
  for (const match of pseudoClasses) {
    const name = match[1]?.toLowerCase();
    const arg = match[2];
    if (!name) {
      return false;
    }
    if (name === "root" || name === "host") {
      if (!policy.allowGlobalSelectors) {
        return false;
      }
      continue;
    }
    if (!SAFE_PSEUDO_CLASSES.has(name)) {
      return false;
    }
    if ((name === "is" || name === "where" || name === "not") && arg) {
      const inner = arg.slice(1, -1).trim();
      const parts = splitSelectorList(inner);
      if (parts.length === 0 || !parts.every((part) => isSingleSelectorSafe(part, policy))) {
        return false;
      }
    }
  }

  if (!policy.allowGlobalSelectors) {
    if (decoded.includes("*")) {
      return false;
    }
    const typeTokens = decoded.matchAll(/(?:^|[\s>+~,(])([a-zA-Z][a-zA-Z0-9-]*)/g);
    for (const match of typeTokens) {
      const tag = match[1]?.toLowerCase();
      if (tag && GLOBAL_SELECTORS.has(tag)) {
        return false;
      }
    }
  }

  return true;
}

function measureSelectorComplexity(selector: string): number {
  const trimmed = selector.trim();
  if (!trimmed) {
    return 0;
  }
  let complexity = 1;
  let pendingCombinator = false;
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: string | null = null;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]!;
    if (quote) {
      if (ch === "\\" && i + 1 < trimmed.length) {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(") {
      parenDepth += 1;
      continue;
    }
    if (ch === ")" && parenDepth > 0) {
      parenDepth -= 1;
      continue;
    }
    if (ch === "[") {
      bracketDepth += 1;
      continue;
    }
    if (ch === "]" && bracketDepth > 0) {
      bracketDepth -= 1;
      continue;
    }
    if (parenDepth > 0 || bracketDepth > 0) {
      continue;
    }
    if (
      ch === " " ||
      ch === "\t" ||
      ch === "\n" ||
      ch === "\r" ||
      ch === ">" ||
      ch === "+" ||
      ch === "~"
    ) {
      pendingCombinator = true;
      continue;
    }
    if (pendingCombinator) {
      complexity += 1;
      pendingCombinator = false;
    }
    if (ch === ":") {
      complexity += 1;
      if (trimmed[i + 1] === ":") {
        i += 1;
      }
    }
  }

  return complexity;
}

export function sanitizeSelectorList(
  rawSelector: string,
  policy: ResolvedCssPolicy,
): { kept: string[]; removed: string[] } {
  const parts = splitSelectorList(rawSelector);
  const kept: string[] = [];
  const removed: string[] = [];

  for (const part of parts) {
    if (part.length > policy.limits.maxSelectorLength) {
      throw new PureParseError(
        `Selector length ${part.length} exceeds limit (${policy.limits.maxSelectorLength})`,
        "RESOURCE_LIMIT",
      );
    }

    if (
      measureSelectorComplexity(part) > policy.limits.maxSelectorComplexity ||
      !isSingleSelectorSafe(part, policy)
    ) {
      removed.push(part);
      continue;
    }

    kept.push(policy.scope ? `${policy.scope} ${part}` : part);
  }

  return { kept, removed };
}
