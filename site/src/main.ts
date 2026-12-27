import {
  compilePureFn,
  createPureFnCache,
  inspectPureCss,
  inspectPureHtml,
  PureParseError,
  parsePureCss,
  parsePureHtml,
  parsePureUi,
} from "@samirdamle/pure-parser";
import { type HighlightLang, highlightCode } from "./highlight";
import { CSS_PRESETS, FN_PRESETS, HTML_PRESETS, UI_DEFAULT } from "./presets";
import "./styles.css";

type TabId = "fn" | "html" | "css" | "ui";

const fnCache = createPureFnCache({ maxEntries: 64 });

const state = {
  tab: "fn" as TabId,
  theme: "dark" as "dark" | "light",
  fn: {
    code: FN_PRESETS[0]!.code,
    args: FN_PRESETS[0]!.args,
    allowRandom: false,
  },
  html: {
    input: HTML_PRESETS[0]!.html,
    allowLinks: true,
    allowClasses: "card",
    allowProtocolRelative: false,
    strict: false,
  },
  css: {
    input: CSS_PRESETS[0]!.css,
    scope: ".pp-card",
    allowUrls: false,
    allowImportant: false,
    allowCustomProperties: false,
    allowMedia: false,
    strict: false,
  },
  ui: { ...UI_DEFAULT },
};

const MAX_HASH_LENGTH = 20_000;

function encodeStateHash(): string {
  const payload = JSON.stringify({
    tab: state.tab,
    fn: state.fn,
    html: state.html,
    css: state.css,
    ui: state.ui,
  });
  const bytes = new TextEncoder().encode(payload);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  const base64Url = btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return `#s=${base64Url}`;
}

function hydrateStateFromHash(): void {
  const hash = window.location.hash;
  if (!hash.startsWith("#s=") || hash.length > MAX_HASH_LENGTH) {
    return;
  }
  try {
    const raw = hash.slice(3).replaceAll("-", "+").replaceAll("_", "/");
    const padded = raw + "=".repeat((4 - (raw.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;

    if (
      parsed.tab === "fn" ||
      parsed.tab === "html" ||
      parsed.tab === "css" ||
      parsed.tab === "ui"
    ) {
      state.tab = parsed.tab;
    }

    const fn = parsed.fn as Record<string, unknown> | undefined;
    if (fn && typeof fn === "object") {
      if (typeof fn.code === "string") state.fn.code = fn.code;
      if (typeof fn.args === "string") state.fn.args = fn.args;
      if (typeof fn.allowRandom === "boolean") state.fn.allowRandom = fn.allowRandom;
    }

    const html = parsed.html as Record<string, unknown> | undefined;
    if (html && typeof html === "object") {
      if (typeof html.input === "string") state.html.input = html.input;
      if (typeof html.allowClasses === "string") state.html.allowClasses = html.allowClasses;
      if (typeof html.allowLinks === "boolean") state.html.allowLinks = html.allowLinks;
      if (typeof html.allowProtocolRelative === "boolean") {
        state.html.allowProtocolRelative = html.allowProtocolRelative;
      }
      if (typeof html.strict === "boolean") state.html.strict = html.strict;
    }

    const css = parsed.css as Record<string, unknown> | undefined;
    if (css && typeof css === "object") {
      if (typeof css.input === "string") state.css.input = css.input;
      if (typeof css.scope === "string") state.css.scope = css.scope;
      if (typeof css.allowUrls === "boolean") state.css.allowUrls = css.allowUrls;
      if (typeof css.allowImportant === "boolean") state.css.allowImportant = css.allowImportant;
      if (typeof css.allowCustomProperties === "boolean") {
        state.css.allowCustomProperties = css.allowCustomProperties;
      }
      if (typeof css.allowMedia === "boolean") state.css.allowMedia = css.allowMedia;
      if (typeof css.strict === "boolean") state.css.strict = css.strict;
    }

    const ui = parsed.ui as Record<string, unknown> | undefined;
    if (ui && typeof ui === "object") {
      if (typeof ui.html === "string") state.ui.html = ui.html;
      if (typeof ui.css === "string") state.ui.css = ui.css;
      if (typeof ui.fn === "string") state.ui.fn = ui.fn;
      if (typeof ui.args === "string") state.ui.args = ui.args;
      if (typeof ui.allowClasses === "string") state.ui.allowClasses = ui.allowClasses;
      if (typeof ui.scope === "string") state.ui.scope = ui.scope;
    }
  } catch {
    // Ignore malformed hash payloads safely
  }
}

function renderCodeEditor(id: string, value: string, lang: HighlightLang, compact = false): string {
  const trailing = value.endsWith("\n") ? `${value} ` : value;
  return `
    <div class="code-editor-wrap ${compact ? "compact" : ""}">
      <pre class="code-highlight" id="${id}-hl" aria-hidden="true">${highlightCode(trailing, lang)}</pre>
      <textarea id="${id}" class="code-input" data-hl-lang="${lang}" data-hl-target="${id}-hl" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off">${escapeHtml(value)}</textarea>
    </div>
  `;
}

function renderCopyBtn(targetId: string): string {
  return `<button class="copy-btn" data-copy-target="${targetId}">Copy</button>`;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function parseClassList(raw: string): string[] | undefined {
  const items = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

function buildIframeDoc(safeHtml: string, safeCss = ""): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  body { margin: 0; padding: 14px; font-family: system-ui, -apple-system, sans-serif; color: #f1f5f9; background: #0f172a; }
  a { color: #818cf8; }
  ${safeCss}
</style>
</head>
<body>${safeHtml}</body>
</html>`;
}

function formatError(err: unknown): { code: string; message: string; loc?: string } {
  if (err instanceof PureParseError) {
    return {
      code: err.code,
      message: err.message,
      loc: err.loc ? `Line ${err.loc.line}, Col ${err.loc.column}` : undefined,
    };
  }
  return {
    code: "ERROR",
    message: err instanceof Error ? err.message : String(err),
  };
}

function renderFnOutput(): string {
  const t0 = performance.now();
  try {
    const compiled = compilePureFn<(...args: unknown[]) => unknown>(state.fn.code, {
      allowRandom: state.fn.allowRandom,
      cache: fnCache,
    });
    const parseMs = performance.now() - t0;

    let args: unknown[];
    try {
      const parsed = JSON.parse(state.fn.args || "[]") as unknown;
      if (!Array.isArray(parsed)) {
        throw new Error("Arguments must be a JSON array.");
      }
      args = parsed;
    } catch (jsonErr) {
      return `
        <div class="pane-header">
          <span class="pane-title">Result</span>
          <span class="badge warn">INVALID JSON ARGS</span>
        </div>
        <pre class="output-box error">${escapeHtml((jsonErr as Error).message)}</pre>
      `;
    }

    const t1 = performance.now();
    const result = compiled.fn(...args);
    const execMs = performance.now() - t1;
    const r = compiled.report;

    const methodChips =
      r.usedMethods.length > 0
        ? r.usedMethods.map((m) => `<span class="chip mono">${escapeHtml(m)}</span>`).join("")
        : `<span class="chip">none</span>`;

    return `
      <div class="pane-header">
        <span class="pane-title">Execution Output</span>
        <div style="display:flex;gap:8px;align-items:center">${renderCopyBtn("out-fn-json")}<span class="badge ok">PURE &amp; ISOLATED</span></div>
      </div>
      <pre class="output-box mono" id="out-fn-json">${highlightCode(JSON.stringify(result, null, 2) ?? String(result), "json")}</pre>
      <div class="metrics-grid">
        <div class="metric"><div class="metric-k">Compile / Cache</div><div class="metric-v mono">${parseMs.toFixed(2)} ms</div></div>
        <div class="metric"><div class="metric-k">Execute</div><div class="metric-v mono">${execMs.toFixed(2)} ms</div></div>
        <div class="metric"><div class="metric-k">AST Depth</div><div class="metric-v mono">${r.astDepth}</div></div>
        <div class="metric"><div class="metric-k">AST Nodes</div><div class="metric-v mono">${r.nodeCount}</div></div>
      </div>
      <div>
        <div class="pane-title" style="margin-bottom:6px">Params</div>
        <div class="chips">${r.params.length ? r.params.map((p) => `<span class="chip ok mono">${escapeHtml(p)}</span>`).join("") : `<span class="chip">none</span>`}</div>
      </div>
      <div>
        <div class="pane-title" style="margin-bottom:6px">Allowed Calls Used</div>
        <div class="chips">${methodChips}</div>
      </div>
    `;
  } catch (err) {
    const info = formatError(err);
    return `
      <div class="pane-header">
        <span class="pane-title">Security Gate</span>
        <span class="badge danger">BLOCKED · ${escapeHtml(info.code)}</span>
      </div>
      <pre class="output-box error mono">${escapeHtml(info.message)}${info.loc ? `\n${escapeHtml(info.loc)}` : ""}</pre>
      <p style="margin:0;font-size:12.5px;color:var(--text-muted)">
        Zero code ran. The pure AST interpreter rejected this input before execution.
      </p>
    `;
  }
}

function renderHtmlOutput(): string {
  const allowClasses = parseClassList(state.html.allowClasses);
  const options = {
    allowLinks: state.html.allowLinks,
    allowClasses,
    allowProtocolRelative: state.html.allowProtocolRelative,
    strict: state.html.strict,
  };
  try {
    const report = inspectPureHtml(state.html.input, options);
    const clean = parsePureHtml(state.html.input, options);
    const badge = report.changed
      ? `<span class="badge warn">SANITIZED</span>`
      : `<span class="badge ok">CLEAN</span>`;

    const removedChips = [
      ...report.removedTags.map(
        (t) => `<span class="chip danger mono">&lt;${escapeHtml(t)}&gt;</span>`,
      ),
      ...report.removedAttributes.map(
        (a) =>
          `<span class="chip danger mono">${escapeHtml(a.tag)}[${escapeHtml(a.attribute)}]</span>`,
      ),
      ...report.removedSchemes.map(
        (s) => `<span class="chip danger mono">${escapeHtml(s)}:</span>`,
      ),
    ];

    return `
      <div class="pane-header">
        <span class="pane-title">Sanitized HTML</span>
        <div style="display:flex;gap:8px;align-items:center">${renderCopyBtn("out-html-clean")}${badge}</div>
      </div>
      <pre class="output-box mono" id="out-html-clean">${highlightCode(clean, "html")}</pre>
      <div class="pane-title">Sandboxed Preview <span style="opacity:.65">(iframe sandbox="")</span></div>
      <iframe class="preview-frame" sandbox="" srcdoc="${escapeHtml(buildIframeDoc(clean))}"></iframe>
      <div class="pane-title">Removed Items (${removedChips.length})</div>
      <div class="chips">${removedChips.length ? removedChips.join("") : `<span class="chip ok">Nothing removed</span>`}</div>
    `;
  } catch (err) {
    const info = formatError(err);
    return `
      <div class="pane-header">
        <span class="pane-title">Strict Policy Gate</span>
        <span class="badge danger">REJECTED · ${escapeHtml(info.code)}</span>
      </div>
      <pre class="output-box error mono">${escapeHtml(info.message)}</pre>
    `;
  }
}

function renderCssOutput(): string {
  const options = {
    scope: state.css.scope.trim() || undefined,
    allowUrls: state.css.allowUrls,
    allowImportant: state.css.allowImportant,
    allowCustomProperties: state.css.allowCustomProperties,
    allowAtRules: state.css.allowMedia ? (["media"] as const) : [],
    strict: state.css.strict,
  };
  try {
    const report = inspectPureCss(state.css.input, {
      ...options,
      allowAtRules: [...options.allowAtRules],
    });
    const clean = parsePureCss(state.css.input, {
      ...options,
      allowAtRules: [...options.allowAtRules],
    });
    const badge = report.changed
      ? `<span class="badge warn">SANITIZED</span>`
      : `<span class="badge ok">CLEAN</span>`;

    const removedChips = [
      ...report.removedAtRules.map((a) => `<span class="chip danger mono">${escapeHtml(a)}</span>`),
      ...report.removedSelectors.map(
        (s) => `<span class="chip danger mono">${escapeHtml(s)}</span>`,
      ),
      ...report.removedProperties.map(
        (p) => `<span class="chip danger mono">${escapeHtml(p.property)}</span>`,
      ),
      ...report.removedValues.map(
        (v) => `<span class="chip danger mono">${escapeHtml(v.reason)}</span>`,
      ),
    ];

    const scopeClass = state.css.scope.trim().startsWith(".")
      ? state.css.scope.trim().slice(1)
      : "";
    const previewHtml = `<div class="${escapeHtml(scopeClass)}"><div class="card"><span class="badge">Scoped CSS</span><h3 class="title">Safe Presentation Style</h3><p class="body muted">Host page layout stays untouched.</p></div></div>`;

    return `
      <div class="pane-header">
        <span class="pane-title">Sanitized CSS</span>
        <div style="display:flex;gap:8px;align-items:center">${renderCopyBtn("out-css-clean")}${badge}</div>
      </div>
      <pre class="output-box mono" id="out-css-clean">${clean ? highlightCode(clean, "css") : escapeHtml("(empty — all rules stripped)")}</pre>
      <div class="pane-title">Sandboxed Preview</div>
      <iframe class="preview-frame" sandbox="" srcdoc="${escapeHtml(buildIframeDoc(previewHtml, clean))}"></iframe>
      <div class="pane-title">Removed Items (${removedChips.length})</div>
      <div class="chips">${removedChips.length ? removedChips.join("") : `<span class="chip ok">Nothing removed</span>`}</div>
    `;
  } catch (err) {
    const info = formatError(err);
    return `
      <div class="pane-header">
        <span class="pane-title">Policy Gate</span>
        <span class="badge danger">REJECTED · ${escapeHtml(info.code)}</span>
      </div>
      <pre class="output-box error mono">${escapeHtml(info.message)}</pre>
    `;
  }
}

function renderUiOutput(): string {
  try {
    const allowClasses = parseClassList(state.ui.allowClasses);
    const ui = parsePureUi<(...args: unknown[]) => Record<string, unknown>>(
      {
        html: state.ui.html,
        css: state.ui.css,
        fn: state.ui.fn,
      },
      {
        allowClasses,
        scope: state.ui.scope.trim() || undefined,
      },
    );

    const parsedArgs = JSON.parse(state.ui.args || "[]") as unknown[];
    const model = ui.fn ? ui.fn(...parsedArgs) : {};

    let renderedHtml = ui.html ?? "";
    if (model && typeof model === "object") {
      for (const [key, val] of Object.entries(model)) {
        renderedHtml = renderedHtml.replaceAll(`{{${key}}}`, escapeHtml(String(val)));
      }
    }

    const scopeClass = state.ui.scope.trim().startsWith(".") ? state.ui.scope.trim().slice(1) : "";
    const wrapped = `<div class="${escapeHtml(scopeClass)}">${renderedHtml}</div>`;

    return `
      <div class="pane-header">
        <span class="pane-title">Combined Sandboxed Preview</span>
        <span class="badge ok">JS + HTML + CSS SAFE</span>
      </div>
      <iframe class="preview-frame" style="height:200px" sandbox="" srcdoc="${escapeHtml(buildIframeDoc(wrapped, ui.css ?? ""))}"></iframe>
      <div class="pane-header">
        <span class="pane-title">Computed Data (from Pure AST)</span>
        ${renderCopyBtn("out-ui-data")}
      </div>
      <pre class="output-box mono" id="out-ui-data" style="max-height:110px">${highlightCode(JSON.stringify(model, null, 2), "json")}</pre>
      <div class="pane-header">
        <span class="pane-title">Sanitized CSS</span>
        ${renderCopyBtn("out-ui-css")}
      </div>
      <pre class="output-box mono" id="out-ui-css" style="max-height:130px">${highlightCode(ui.css ?? "", "css")}</pre>
    `;
  } catch (err) {
    const info = formatError(err);
    return `
      <div class="pane-header">
        <span class="pane-title">Bundle Gate</span>
        <span class="badge danger">BLOCKED · ${escapeHtml(info.code)}</span>
      </div>
      <pre class="output-box error mono">${escapeHtml(info.message)}</pre>
    `;
  }
}

function updateOutput(): void {
  const outputEl = document.getElementById("output-pane");
  if (!outputEl) {
    return;
  }
  if (state.tab === "fn") {
    outputEl.innerHTML = renderFnOutput();
  } else if (state.tab === "html") {
    outputEl.innerHTML = renderHtmlOutput();
  } else if (state.tab === "css") {
    outputEl.innerHTML = renderCssOutput();
  } else {
    outputEl.innerHTML = renderUiOutput();
  }
  for (const btn of outputEl.querySelectorAll<HTMLButtonElement>("[data-copy-target]")) {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.copyTarget;
      const target = targetId ? document.getElementById(targetId) : null;
      if (!target) {
        return;
      }
      navigator.clipboard?.writeText(target.textContent ?? "");
      btn.textContent = "Copied";
      setTimeout(() => {
        btn.textContent = "Copy";
      }, 1500);
    });
  }
}

function renderPresets(): string {
  if (state.tab === "fn") {
    return `
      <span class="presets-label">Try preset</span>
      ${FN_PRESETS.map(
        (p) =>
          `<button class="preset-btn ${p.kind}" data-fn-preset="${p.id}">${escapeHtml(p.label)}</button>`,
      ).join("")}
    `;
  }
  if (state.tab === "html") {
    return `
      <span class="presets-label">Try preset</span>
      ${HTML_PRESETS.map(
        (p) =>
          `<button class="preset-btn ${p.kind}" data-html-preset="${p.id}">${escapeHtml(p.label)}</button>`,
      ).join("")}
    `;
  }
  if (state.tab === "css") {
    return `
      <span class="presets-label">Try preset</span>
      ${CSS_PRESETS.map(
        (p) =>
          `<button class="preset-btn ${p.kind}" data-css-preset="${p.id}">${escapeHtml(p.label)}</button>`,
      ).join("")}
    `;
  }
  return `<span class="presets-label">Combined</span><span style="font-size:12px;color:var(--text-muted)">Shared <code>allowClasses</code> and <code>scope</code> policy across HTML, CSS, and pure JS data binding.</span>`;
}

function renderInputPane(): string {
  if (state.tab === "fn") {
    return `
      <div class="pane-header">
        <span class="pane-title">Untrusted JS Arrow Function</span>
        <span class="chip mono">no eval / no Function</span>
      </div>
      ${renderCodeEditor("fn-code", state.fn.code, "js")}
      <div class="pane-header">
        <span class="pane-title">Arguments (JSON Array)</span>
      </div>
      ${renderCodeEditor("fn-args", state.fn.args, "json", true)}
      <div class="options-bar">
        <label><input type="checkbox" id="fn-random" ${state.fn.allowRandom ? "checked" : ""}/> allowRandom (Math.random)</label>
      </div>
    `;
  }
  if (state.tab === "html") {
    return `
      <div class="pane-header">
        <span class="pane-title">Untrusted HTML Input</span>
        <span class="chip mono">htmlparser2 + sanitize-html</span>
      </div>
      ${renderCodeEditor("html-input", state.html.input, "html")}
      <div class="options-bar">
        <label><input type="checkbox" id="html-links" ${state.html.allowLinks ? "checked" : ""}/> allowLinks</label>
        <label><input type="checkbox" id="html-proto" ${state.html.allowProtocolRelative ? "checked" : ""}/> allowProtocolRelative</label>
        <label><input type="checkbox" id="html-strict" ${state.html.strict ? "checked" : ""}/> strict</label>
        <label>allowClasses <input type="text" id="html-classes" class="text-input mono" value="${escapeHtml(state.html.allowClasses)}" placeholder="card, prose"/></label>
      </div>
    `;
  }
  if (state.tab === "css") {
    return `
      <div class="pane-header">
        <span class="pane-title">Untrusted CSS Input</span>
        <span class="chip mono">PostCSS allowlist</span>
      </div>
      ${renderCodeEditor("css-input", state.css.input, "css")}
      <div class="options-bar">
        <label>scope <input type="text" id="css-scope" class="text-input mono" value="${escapeHtml(state.css.scope)}" placeholder=".pp-card"/></label>
        <label><input type="checkbox" id="css-media" ${state.css.allowMedia ? "checked" : ""}/> @media</label>
        <label><input type="checkbox" id="css-urls" ${state.css.allowUrls ? "checked" : ""}/> allowUrls</label>
        <label><input type="checkbox" id="css-important" ${state.css.allowImportant ? "checked" : ""}/> !important</label>
        <label><input type="checkbox" id="css-vars" ${state.css.allowCustomProperties ? "checked" : ""}/> --vars</label>
        <label><input type="checkbox" id="css-strict" ${state.css.strict ? "checked" : ""}/> strict</label>
      </div>
    `;
  }
  return `
    <div class="pane-title">HTML</div>
    ${renderCodeEditor("ui-html", state.ui.html, "html", true)}
    <div class="pane-title">CSS</div>
    ${renderCodeEditor("ui-css", state.ui.css, "css", true)}
    <div class="pane-title">Pure JS Transform</div>
    ${renderCodeEditor("ui-fn", state.ui.fn, "js", true)}
    <div class="options-bar">
      <label class="grow">allowClasses <input type="text" id="ui-classes" class="text-input fluid mono" value="${escapeHtml(state.ui.allowClasses)}"/></label>
      <label>scope <input type="text" id="ui-scope" class="text-input mono" value="${escapeHtml(state.ui.scope)}"/></label>
      <label class="grow" style="flex-basis:100%">args <input type="text" id="ui-args" class="text-input fluid mono" value="${escapeHtml(state.ui.args)}"/></label>
    </div>
  `;
}

function render(): void {
  const app = document.getElementById("app")!;
  document.documentElement.setAttribute("data-theme", state.theme);

  app.innerHTML = `
    <header class="topbar">
      <div class="container topbar-inner">
        <a class="brand" href="#">
          <span class="brand-mark">{ }</span>
          <span>@samirdamle/pure-parser</span>
          <span class="version-pill mono">v0.4.1</span>
        </a>
        <div class="nav-actions">
          <a class="nav-link" href="https://github.com/samirdamle/pure-parser" target="_blank" rel="noreferrer">GitHub</a>
          <a class="nav-link" href="https://github.com/samirdamle/pure-parser/blob/main/SECURITY.md" target="_blank" rel="noreferrer">Security</a>
          <button class="icon-btn" id="theme-toggle">${state.theme === "dark" ? "Light" : "Dark"}</button>
        </div>
      </div>
    </header>

    <main class="container">
      <section class="hero">
        <h1>Safely parse untrusted JS, HTML, and CSS before they touch your app.</h1>
        <p>Built for LLM outputs, user formulas, dynamic cards, and rich templates. Test real exploits right in the live sandbox below.</p>
        <div class="install-bar mono">
          <span>npm install @samirdamle/pure-parser</span>
          <button class="copy-btn" id="copy-install">Copy</button>
        </div>
      </section>

      <section class="playground">
        <div class="tab-bar">
          <div class="tabs">
            <button class="tab-btn ${state.tab === "fn" ? "active" : ""}" data-tab="fn">JS Function <span class="tab-sub mono">/fn</span></button>
            <button class="tab-btn ${state.tab === "html" ? "active" : ""}" data-tab="html">HTML <span class="tab-sub mono">/html</span></button>
            <button class="tab-btn ${state.tab === "css" ? "active" : ""}" data-tab="css">CSS <span class="tab-sub mono">/css</span></button>
            <button class="tab-btn ${state.tab === "ui" ? "active" : ""}" data-tab="ui">Combined UI <span class="tab-sub mono">parsePureUi</span></button>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <button class="copy-btn" id="share-link" style="padding:7px 12px;font-size:13px">Share Link</button>
          </div>
        </div>
        <div class="presets-row">${renderPresets()}</div>
        <div class="panes">
          <div class="pane">
            ${renderInputPane()}
            <div style="display:flex;justify-content:flex-end;margin-top:4px">
              <button class="run-btn" id="run-now">Run &amp; Inspect</button>
            </div>
          </div>
          <div class="pane" id="output-pane"></div>
        </div>
      </section>

      <section class="cards">
        <div class="card">
          <h3>Pure JS AST Interpreter</h3>
          <p>Evaluates synchronous arrow functions without <code>eval</code> or <code>new Function</code>.</p>
          <ul>
            <li>Blocks <code>process</code>, <code>globalThis</code>, <code>fetch</code>, and prototype chains</li>
            <li>Supports <code>?.</code>, <code>??</code>, <code>...</code>, defaults, rest, and pure array/string helpers</li>
            <li>Enforces step, depth, array, string, and object budgets</li>
          </ul>
        </div>
        <div class="card">
          <h3>Presentation-Only HTML</h3>
          <p>Allows safe formatting while stopping XSS, phishing links, and layout spoofing.</p>
          <ul>
            <li>Blocks protocol-relative <code>//</code> URLs and entity-encoded scripts</li>
            <li>Forces <code>rel="noopener noreferrer nofollow"</code> on links</li>
            <li>Zero false positives in <code>strict</code> mode on benign markup</li>
          </ul>
        </div>
        <div class="card">
          <h3>Presentation-Only CSS</h3>
          <p>Parses with PostCSS into a clean deny-by-default stylesheet or <code>CSSStyleSheet</code>.</p>
          <ul>
            <li>Blocks <code>@import</code>, <code>@font-face</code>, <code>url()</code>, and hex escapes</li>
            <li>Blocks <code>position: fixed</code>, <code>z-index</code>, and attribute probes</li>
            <li>Prefixes every rule with your container <code>scope</code></li>
          </ul>
        </div>
      </section>

      <footer class="footer">
        <span>MIT License · Built by Samir Damle</span>
        <span>
          <a href="https://github.com/samirdamle/pure-parser/tree/main/docs/adr" target="_blank" rel="noreferrer">ADRs</a> ·
          <a href="https://github.com/samirdamle/pure-parser/blob/main/CHANGELOG.md" target="_blank" rel="noreferrer">Changelog</a> ·
          <a href="https://github.com/samirdamle/pure-parser/releases" target="_blank" rel="noreferrer">Releases</a>
        </span>
      </footer>
    </main>
  `;

  updateOutput();
  bindEvents();
}

function bindEvents(): void {
  document.getElementById("theme-toggle")?.addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    render();
  });

  document.getElementById("copy-install")?.addEventListener("click", (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    navigator.clipboard?.writeText("npm install @samirdamle/pure-parser");
    btn.textContent = "Copied";
    setTimeout(() => {
      btn.textContent = "Copy";
    }, 1500);
  });

  document.getElementById("share-link")?.addEventListener("click", (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const hash = encodeStateHash();
    if (hash.length > MAX_HASH_LENGTH) {
      btn.textContent = "Too large";
      setTimeout(() => {
        btn.textContent = "Share Link";
      }, 1800);
      return;
    }
    window.history.replaceState(null, "", hash);
    navigator.clipboard?.writeText(window.location.href);
    btn.textContent = "Link copied";
    setTimeout(() => {
      btn.textContent = "Share Link";
    }, 1800);
  });

  document.getElementById("run-now")?.addEventListener("click", updateOutput);

  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
    btn.addEventListener("click", () => {
      state.tab = btn.dataset.tab as TabId;
      render();
    });
  }

  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-fn-preset]")) {
    btn.addEventListener("click", () => {
      const preset = FN_PRESETS.find((p) => p.id === btn.dataset.fnPreset);
      if (preset) {
        state.fn.code = preset.code;
        state.fn.args = preset.args;
        state.fn.allowRandom = false;
        render();
      }
    });
  }

  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-html-preset]")) {
    btn.addEventListener("click", () => {
      const preset = HTML_PRESETS.find((p) => p.id === btn.dataset.htmlPreset);
      if (preset) {
        state.html.input = preset.html;
        state.html.allowLinks = preset.allowLinks ?? false;
        state.html.allowClasses = preset.allowClasses ?? "";
        render();
      }
    });
  }

  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-css-preset]")) {
    btn.addEventListener("click", () => {
      const preset = CSS_PRESETS.find((p) => p.id === btn.dataset.cssPreset);
      if (preset) {
        state.css.input = preset.css;
        state.css.scope = preset.scope ?? ".pp-card";
        render();
      }
    });
  }

  const bindText = (id: string, onChange: (val: string) => void) => {
    const el = document.getElementById(id) as HTMLTextAreaElement | HTMLInputElement | null;
    if (!el) {
      return;
    }
    const hlTargetId = el.dataset.hlTarget;
    const hlLang = el.dataset.hlLang as HighlightLang | undefined;
    const hlEl = hlTargetId ? document.getElementById(hlTargetId) : null;

    if (hlEl && el instanceof HTMLTextAreaElement) {
      el.addEventListener("scroll", () => {
        hlEl.scrollTop = el.scrollTop;
        hlEl.scrollLeft = el.scrollLeft;
      });
    }

    el.addEventListener("input", () => {
      const value = el.value;
      if (hlEl && hlLang) {
        const trailing = value.endsWith("\n") ? `${value} ` : value;
        hlEl.innerHTML = highlightCode(trailing, hlLang);
        hlEl.scrollTop = el.scrollTop;
        hlEl.scrollLeft = el.scrollLeft;
      }
      onChange(value);
      updateOutput();
    });
  };
  const bindCheck = (id: string, onChange: (checked: boolean) => void) => {
    document.getElementById(id)?.addEventListener("change", (ev) => {
      onChange((ev.currentTarget as HTMLInputElement).checked);
      updateOutput();
    });
  };

  bindText("fn-code", (v) => {
    state.fn.code = v;
  });
  bindText("fn-args", (v) => {
    state.fn.args = v;
  });
  bindCheck("fn-random", (c) => {
    state.fn.allowRandom = c;
  });

  bindText("html-input", (v) => {
    state.html.input = v;
  });
  bindText("html-classes", (v) => {
    state.html.allowClasses = v;
  });
  bindCheck("html-links", (c) => {
    state.html.allowLinks = c;
  });
  bindCheck("html-proto", (c) => {
    state.html.allowProtocolRelative = c;
  });
  bindCheck("html-strict", (c) => {
    state.html.strict = c;
  });

  bindText("css-input", (v) => {
    state.css.input = v;
  });
  bindText("css-scope", (v) => {
    state.css.scope = v;
  });
  bindCheck("css-media", (c) => {
    state.css.allowMedia = c;
  });
  bindCheck("css-urls", (c) => {
    state.css.allowUrls = c;
  });
  bindCheck("css-important", (c) => {
    state.css.allowImportant = c;
  });
  bindCheck("css-vars", (c) => {
    state.css.allowCustomProperties = c;
  });
  bindCheck("css-strict", (c) => {
    state.css.strict = c;
  });

  bindText("ui-html", (v) => {
    state.ui.html = v;
  });
  bindText("ui-css", (v) => {
    state.ui.css = v;
  });
  bindText("ui-fn", (v) => {
    state.ui.fn = v;
  });
  bindText("ui-classes", (v) => {
    state.ui.allowClasses = v;
  });
  bindText("ui-scope", (v) => {
    state.ui.scope = v;
  });
  bindText("ui-args", (v) => {
    state.ui.args = v;
  });
}

hydrateStateFromHash();
window.addEventListener("hashchange", () => {
  hydrateStateFromHash();
  render();
});
window.addEventListener("keydown", (ev) => {
  if ((ev.metaKey || ev.ctrlKey) && ev.key === "Enter") {
    ev.preventDefault();
    updateOutput();
  }
});
render();
