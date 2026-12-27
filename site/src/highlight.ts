export type HighlightLang = "js" | "json" | "html" | "css";

function esc(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function span(cls: string, text: string): string {
  return `<span class="tok-${cls}">${esc(text)}</span>`;
}

const JS_KEYWORDS = new Set([
  "const",
  "let",
  "var",
  "return",
  "if",
  "else",
  "true",
  "false",
  "null",
  "undefined",
  "typeof",
  "void",
  "in",
  "of",
  "function",
  "async",
  "await",
  "while",
  "for",
  "new",
  "class",
]);

const JS_GLOBALS = new Set([
  "Math",
  "Number",
  "String",
  "Boolean",
  "Array",
  "Object",
  "JSON",
  "globalThis",
  "process",
  "window",
  "document",
  "fetch",
]);

function highlightJs(code: string): string {
  const tokenRegex =
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|`(?:\\[\s\S]|[^`])*`|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_$][a-zA-Z0-9_$]*\b|=>|[?.]{2,3}|[{}()[\],;:+\-*/%=&|!<>]+)/g;
  let out = "";
  let last = 0;

  for (const match of code.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      out += esc(code.slice(last, idx));
    }
    const tok = match[0];
    if (tok.startsWith("//") || tok.startsWith("/*")) {
      out += span("comment", tok);
    } else if (tok.startsWith("`") || tok.startsWith('"') || tok.startsWith("'")) {
      out += span("string", tok);
    } else if (/^\d/.test(tok)) {
      out += span("number", tok);
    } else if (JS_KEYWORDS.has(tok)) {
      out += span("keyword", tok);
    } else if (JS_GLOBALS.has(tok)) {
      out += span("type", tok);
    } else if (tok === "=>" || /^[^\w$]/.test(tok)) {
      out += span("punct", tok);
    } else {
      out += esc(tok);
    }
    last = idx + tok.length;
  }

  if (last < code.length) {
    out += esc(code.slice(last));
  }
  return out;
}

function highlightJson(code: string): string {
  const tokenRegex =
    /("(?:\\[\s\S]|[^"\\])*"(?=\s*:)|"(?:\\[\s\S]|[^"\\])*"|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b|\b(?:true|false|null)\b|[{}\[\],:])/g;
  let out = "";
  let last = 0;

  for (const match of code.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      out += esc(code.slice(last, idx));
    }
    const tok = match[0];
    if (tok.startsWith('"')) {
      const rest = code.slice(idx + tok.length);
      out += /^\s*:/.test(rest) ? span("prop", tok) : span("string", tok);
    } else if (tok === "true" || tok === "false" || tok === "null") {
      out += span("keyword", tok);
    } else if (/^-?\d/.test(tok)) {
      out += span("number", tok);
    } else {
      out += span("punct", tok);
    }
    last = idx + tok.length;
  }

  if (last < code.length) {
    out += esc(code.slice(last));
  }
  return out;
}

function highlightHtmlTag(tag: string): string {
  const partRegex =
    /(^<\/?[\w-]+|\/?>|[a-zA-Z_:][\w:.-]*(?=\s*=|\s*\/?>|\s+)|"(?:[^"]*)"|'(?:[^']*)'|=)/g;
  let out = "";
  let last = 0;

  for (const match of tag.matchAll(partRegex)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      out += esc(tag.slice(last, idx));
    }
    const part = match[0];
    if (part.startsWith("<")) {
      const prefix = part.startsWith("</") ? "</" : "<";
      const name = part.slice(prefix.length);
      out += span("punct", prefix) + span("tag", name);
    } else if (part === ">" || part === "/>" || part === "=") {
      out += span("punct", part);
    } else if (part.startsWith('"') || part.startsWith("'")) {
      out += span("string", part);
    } else {
      out += span("prop", part);
    }
    last = idx + part.length;
  }

  if (last < tag.length) {
    out += esc(tag.slice(last));
  }
  return out;
}

function highlightHtml(code: string): string {
  const tokenRegex = /(<!--[\s\S]*?-->|<\/?[a-zA-Z][\w-]*(?:\s[^<>]*)?>)/g;
  let out = "";
  let last = 0;

  for (const match of code.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      out += esc(code.slice(last, idx));
    }
    const tok = match[0];
    out += tok.startsWith("<!--") ? span("comment", tok) : highlightHtmlTag(tok);
    last = idx + tok.length;
  }

  if (last < code.length) {
    out += esc(code.slice(last));
  }
  return out;
}

function highlightCss(code: string): string {
  const tokenRegex =
    /(\/\*[\s\S]*?\*\/|@[a-zA-Z-]+|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|#[0-9a-fA-F]{3,8}\b|-?[a-zA-Z_][a-zA-Z0-9_-]*(?=\s*:)|!important\b|\b-?\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|deg|s|ms)?\b|[a-zA-Z-]+(?=\()|\.[a-zA-Z_-][a-zA-Z0-9_-]*|::?[a-zA-Z-]+|[{}();:,])/g;
  let out = "";
  let last = 0;

  for (const match of code.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      out += esc(code.slice(last, idx));
    }
    const tok = match[0];
    if (tok.startsWith("/*")) {
      out += span("comment", tok);
    } else if (tok.startsWith("@") || tok === "!important") {
      out += span("keyword", tok);
    } else if (tok.startsWith('"') || tok.startsWith("'")) {
      out += span("string", tok);
    } else if (tok.startsWith("#")) {
      out += span("number", tok);
    } else if (tok.startsWith(".")) {
      out += span("tag", tok);
    } else if (tok.startsWith(":")) {
      out += /^[;:]$/.test(tok) ? span("punct", tok) : span("type", tok);
    } else if (/^-?\d/.test(tok)) {
      out += span("number", tok);
    } else if (/^[{}();,]$/.test(tok)) {
      out += span("punct", tok);
    } else {
      const rest = code.slice(idx + tok.length);
      if (/^\s*:/.test(rest)) {
        out += span("prop", tok);
      } else if (rest.startsWith("(")) {
        out += span("type", tok);
      } else {
        out += esc(tok);
      }
    }
    last = idx + tok.length;
  }

  if (last < code.length) {
    out += esc(code.slice(last));
  }
  return out;
}

export function highlightCode(code: string, lang: HighlightLang): string {
  switch (lang) {
    case "js":
      return highlightJs(code);
    case "json":
      return highlightJson(code);
    case "html":
      return highlightHtml(code);
    case "css":
      return highlightCss(code);
  }
}
