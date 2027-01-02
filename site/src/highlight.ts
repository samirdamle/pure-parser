export type HighlightLang = "js" | "json" | "html" | "css";

function esc(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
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

export interface HighlightToken {
  cls?: string;
  text: string;
}

function pushText(tokens: HighlightToken[], text: string): void {
  if (text) {
    tokens.push({ text });
  }
}

function pushSpan(tokens: HighlightToken[], cls: string, text: string): void {
  tokens.push({ cls, text });
}

function renderTokens(tokens: HighlightToken[]): string {
  return tokens.map((tok) => (tok.cls ? span(tok.cls, tok.text) : esc(tok.text))).join("");
}

function tokenizeJs(code: string): HighlightToken[] {
  const tokenRegex =
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|`(?:\\[\s\S]|[^`\\])*`|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_$][a-zA-Z0-9_$]*\b|=>|[?.]{2,3}|[{}()[\],;:+\-*/%=&|!<>]+)/g;
  const tokens: HighlightToken[] = [];
  let last = 0;

  for (const match of code.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      pushText(tokens, code.slice(last, idx));
    }
    const tok = match[0];
    if (tok.startsWith("//") || tok.startsWith("/*")) {
      pushSpan(tokens, "comment", tok);
    } else if (tok.startsWith("`") || tok.startsWith('"') || tok.startsWith("'")) {
      pushSpan(tokens, "string", tok);
    } else if (/^\d/.test(tok)) {
      pushSpan(tokens, "number", tok);
    } else if (JS_KEYWORDS.has(tok)) {
      pushSpan(tokens, "keyword", tok);
    } else if (JS_GLOBALS.has(tok)) {
      pushSpan(tokens, "type", tok);
    } else if (tok === "=>" || /^[^\w$]/.test(tok)) {
      pushSpan(tokens, "punct", tok);
    } else {
      pushText(tokens, tok);
    }
    last = idx + tok.length;
  }

  if (last < code.length) {
    pushText(tokens, code.slice(last));
  }
  return tokens;
}

function tokenizeJson(code: string): HighlightToken[] {
  const tokenRegex =
    /("(?:\\[\s\S]|[^"\\])*"(?=\s*:)|"(?:\\[\s\S]|[^"\\])*"|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b|\b(?:true|false|null)\b|[{}[\],:])/g;
  const tokens: HighlightToken[] = [];
  let last = 0;

  for (const match of code.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      pushText(tokens, code.slice(last, idx));
    }
    const tok = match[0];
    if (tok.startsWith('"')) {
      const rest = code.slice(idx + tok.length);
      pushSpan(tokens, /^\s*:/.test(rest) ? "prop" : "string", tok);
    } else if (tok === "true" || tok === "false" || tok === "null") {
      pushSpan(tokens, "keyword", tok);
    } else if (/^-?\d/.test(tok)) {
      pushSpan(tokens, "number", tok);
    } else {
      pushSpan(tokens, "punct", tok);
    }
    last = idx + tok.length;
  }

  if (last < code.length) {
    pushText(tokens, code.slice(last));
  }
  return tokens;
}

function tokenizeHtmlTag(tag: string, tokens: HighlightToken[]): void {
  const partRegex =
    /(^<\/?[\w-]+|\/?>|[a-zA-Z_:][\w:.-]*(?=\s*=|\s*\/?>|\s+)|"(?:[^"]*)"|'(?:[^']*)'|=)/g;
  let last = 0;

  for (const match of tag.matchAll(partRegex)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      pushText(tokens, tag.slice(last, idx));
    }
    const part = match[0];
    if (part.startsWith("<")) {
      const prefix = part.startsWith("</") ? "</" : "<";
      const name = part.slice(prefix.length);
      pushSpan(tokens, "punct", prefix);
      pushSpan(tokens, "tag", name);
    } else if (part === ">" || part === "/>" || part === "=") {
      pushSpan(tokens, "punct", part);
    } else if (part.startsWith('"') || part.startsWith("'")) {
      pushSpan(tokens, "string", part);
    } else {
      pushSpan(tokens, "prop", part);
    }
    last = idx + part.length;
  }

  if (last < tag.length) {
    pushText(tokens, tag.slice(last));
  }
}

function tokenizeHtml(code: string): HighlightToken[] {
  const tokenRegex = /(<!--[\s\S]*?-->|<\/?[a-zA-Z][\w-]*(?:\s[^<>]*)?>)/g;
  const tokens: HighlightToken[] = [];
  let last = 0;

  for (const match of code.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      pushText(tokens, code.slice(last, idx));
    }
    const tok = match[0];
    if (tok.startsWith("<!--")) {
      pushSpan(tokens, "comment", tok);
    } else {
      tokenizeHtmlTag(tok, tokens);
    }
    last = idx + tok.length;
  }

  if (last < code.length) {
    pushText(tokens, code.slice(last));
  }
  return tokens;
}

function tokenizeCss(code: string): HighlightToken[] {
  const tokenRegex =
    /(\/\*[\s\S]*?\*\/|@[a-zA-Z-]+|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|#[0-9a-fA-F]{3,8}\b|-?[a-zA-Z_][a-zA-Z0-9_-]*(?=\s*:)|!important\b|\b-?\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|deg|s|ms)?\b|[a-zA-Z-]+(?=\()|\.[a-zA-Z_-][a-zA-Z0-9_-]*|::?[a-zA-Z-]+|[{}();:,])/g;
  const tokens: HighlightToken[] = [];
  let last = 0;

  for (const match of code.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      pushText(tokens, code.slice(last, idx));
    }
    const tok = match[0];
    if (tok.startsWith("/*")) {
      pushSpan(tokens, "comment", tok);
    } else if (tok.startsWith("@") || tok === "!important") {
      pushSpan(tokens, "keyword", tok);
    } else if (tok.startsWith('"') || tok.startsWith("'")) {
      pushSpan(tokens, "string", tok);
    } else if (tok.startsWith("#")) {
      pushSpan(tokens, "number", tok);
    } else if (tok.startsWith(".")) {
      pushSpan(tokens, "tag", tok);
    } else if (tok.startsWith(":")) {
      pushSpan(tokens, /^[;:]$/.test(tok) ? "punct" : "type", tok);
    } else if (/^-?\d/.test(tok)) {
      pushSpan(tokens, "number", tok);
    } else if (/^[{}();,]$/.test(tok)) {
      pushSpan(tokens, "punct", tok);
    } else {
      const rest = code.slice(idx + tok.length);
      if (/^\s*:/.test(rest)) {
        pushSpan(tokens, "prop", tok);
      } else if (rest.startsWith("(")) {
        pushSpan(tokens, "type", tok);
      } else {
        pushText(tokens, tok);
      }
    }
    last = idx + tok.length;
  }

  if (last < code.length) {
    pushText(tokens, code.slice(last));
  }
  return tokens;
}

export function tokenizeCode(code: string, lang: HighlightLang): HighlightToken[] {
  switch (lang) {
    case "js":
      return tokenizeJs(code);
    case "json":
      return tokenizeJson(code);
    case "html":
      return tokenizeHtml(code);
    case "css":
      return tokenizeCss(code);
  }
}

export function highlightCode(code: string, lang: HighlightLang): string {
  return renderTokens(tokenizeCode(code, lang));
}

export function buildHighlightFragment(code: string, lang: HighlightLang): DocumentFragment {
  const fragment = document.createDocumentFragment();
  for (const tok of tokenizeCode(code, lang)) {
    if (tok.cls) {
      const el = document.createElement("span");
      el.className = `tok-${tok.cls}`;
      el.textContent = tok.text;
      fragment.appendChild(el);
    } else {
      fragment.appendChild(document.createTextNode(tok.text));
    }
  }
  return fragment;
}
