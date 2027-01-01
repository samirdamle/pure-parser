import { PureParseError } from "../errors";
import {
  decodeCssEscapes,
  detectDisallowedCssScheme,
  FORBIDDEN_FUNCTIONS,
  type ResolvedCssPolicy,
  SAFE_DISPLAY_VALUES,
  SAFE_FUNCTIONS,
} from "./policy";

export interface SanitizedDeclaration {
  value: string | null;
  important: boolean;
  reasons: string[];
}

function validateUrlCall(rawArgs: string, policy: ResolvedCssPolicy): string | null {
  if (!policy.allowUrls) {
    return "disallowed url()";
  }
  const trimmed = rawArgs.trim();
  const unquoted =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
      ? trimmed.slice(1, -1).trim()
      : trimmed;

  const badScheme = detectDisallowedCssScheme(
    unquoted,
    policy.allowedSchemes,
    policy.allowProtocolRelative,
  );
  if (badScheme) {
    return `disallowed URL scheme '${badScheme}'`;
  }
  if (policy.hostCheck) {
    const normalized = decodeCssEscapes(unquoted).replace(/[\u0000-\u0020\u007f]+/g, "");
    const badHost = policy.hostCheck(normalized);
    if (badHost) {
      return `disallowed URL host '${badHost}'`;
    }
  }
  return null;
}

export function validateCssFunctions(text: string, policy: ResolvedCssPolicy): string | null {
  const decoded = decodeCssEscapes(text);
  // Block raw escape sequences inside values so browsers cannot interpret escapes differently
  if (text.includes("\\")) {
    return "CSS escape sequences are blocked";
  }
  if (/progid\s*:/i.test(decoded)) {
    return "disallowed legacy progid filter";
  }

  const fnRegex = /(-?[a-zA-Z_][a-zA-Z0-9_-]*)\s*\(/g;
  for (const match of decoded.matchAll(fnRegex)) {
    const fnName = match[1]?.toLowerCase();
    if (!fnName) {
      continue;
    }
    if (fnName === "url") {
      const start = (match.index ?? 0) + match[0].length;
      const closeIdx = decoded.indexOf(")", start);
      if (closeIdx === -1) {
        return "unterminated url()";
      }
      const urlArg = decoded.slice(start, closeIdx);
      const urlError = validateUrlCall(urlArg, policy);
      if (urlError) {
        return urlError;
      }
      continue;
    }
    if (fnName === "var") {
      if (!policy.allowCustomProperties) {
        return "disallowed var()";
      }
      continue;
    }
    if (FORBIDDEN_FUNCTIONS.has(fnName) || !SAFE_FUNCTIONS.has(fnName)) {
      return `disallowed function '${fnName}()'`;
    }
  }

  return null;
}

export function sanitizeDeclarationValue(
  property: string,
  rawValue: string,
  rawImportant: boolean,
  policy: ResolvedCssPolicy,
): SanitizedDeclaration {
  if (rawValue.length > policy.limits.maxValueLength) {
    throw new PureParseError(
      `Declaration value length ${rawValue.length} exceeds limit (${policy.limits.maxValueLength})`,
      "RESOURCE_LIMIT",
    );
  }

  const reasons: string[] = [];
  let important = rawImportant;
  if (rawImportant && !policy.allowImportant) {
    important = false;
    reasons.push("stripped !important");
  }

  const value = rawValue.trim();
  const fnError = validateCssFunctions(value, policy);
  if (fnError) {
    reasons.push(fnError);
    return { value: null, important: false, reasons };
  }

  if (property === "display") {
    const normalized = value.toLowerCase();
    if (!SAFE_DISPLAY_VALUES.has(normalized)) {
      reasons.push(`disallowed display value '${value}'`);
      return { value: null, important: false, reasons };
    }
  }

  return { value, important, reasons };
}
