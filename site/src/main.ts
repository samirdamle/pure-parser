import {
  createPureFnCache,
  pureCompileFn,
  pureInspectCss,
  pureInspectHtml,
  pureInspectUi,
  pureParseCss,
  pureParseHtml,
  pureParseUi,
} from "@samirdamle/pure-parser";
import {
  buildCodeSnippet,
  explainCssReport,
  explainError,
  explainHtmlReport,
  type RemovalNote,
} from "./explain";
import { type HighlightLang, highlightCode } from "./highlight";
import { CSS_PRESETS, FN_PRESETS, HTML_PRESETS, UI_PRESETS } from "./presets";
import "./styles.css";

type TabId = "html" | "fn" | "css" | "ui";

const fnCache = createPureFnCache({ maxEntries: 64 });

function createInitialState() {
  const fnFirst = FN_PRESETS[0]!;
  const htmlFirst = HTML_PRESETS[0]!;
  const cssFirst = CSS_PRESETS[0]!;
  const uiFirst = UI_PRESETS[0]!;

  return {
    tab: "html" as TabId,
    theme: "dark" as "dark" | "light",
    snippetOpen: true,
    activePresets: {
      fn: fnFirst.id,
      html: htmlFirst.id,
      css: cssFirst.id,
      ui: uiFirst.id,
    },
    fn: {
      code: fnFirst.code,
      args: fnFirst.args,
      allowRandom: false,
      maxCodeLength: "10000",
    },
    html: {
      input: htmlFirst.html,
      allowLinks: htmlFirst.allowLinks ?? true,
      allowClasses: htmlFirst.allowClasses ?? "card",
      allowProtocolRelative: false,
      strict: false,
      maxCodeLength: "200000",
    },
    css: {
      input: cssFirst.css,
      scope: cssFirst.scope ?? ".pp-card",
      allowUrls: false,
      allowImportant: false,
      allowCustomProperties: false,
      allowMedia: false,
      strict: false,
      maxCodeLength: "50000",
    },
    ui: {
      html: uiFirst.html,
      css: uiFirst.css,
      fn: uiFirst.fn,
      args: uiFirst.args,
      allowClasses: uiFirst.allowClasses,
      scope: uiFirst.scope,
    },
  };
}

const state = createInitialState();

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
      state.activePresets.fn = "";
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
      state.activePresets.html = "";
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
      state.activePresets.css = "";
    }

    const ui = parsed.ui as Record<string, unknown> | undefined;
    if (ui && typeof ui === "object") {
      if (typeof ui.html === "string") state.ui.html = ui.html;
      if (typeof ui.css === "string") state.ui.css = ui.css;
      if (typeof ui.fn === "string") state.ui.fn = ui.fn;
      if (typeof ui.args === "string") state.ui.args = ui.args;
      if (typeof ui.allowClasses === "string") state.ui.allowClasses = ui.allowClasses;
      if (typeof ui.scope === "string") state.ui.scope = ui.scope;
      state.activePresets.ui = "";
    }
  } catch {
    // Ignore malformed hash payloads safely
  }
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

function renderCodeEditor(id: string, value: string, lang: HighlightLang, compact = false): string {
  const trailing = value.endsWith("\n") ? `${value} ` : value;
  return `
    <div class="code-editor-wrap ${compact ? "compact" : ""}">
      <pre class="code-highlight" id="${id}-hl" aria-hidden="true">${highlightCode(trailing, lang)}</pre>
      <textarea id="${id}" class="code-input" data-hl-lang="${lang}" data-hl-target="${id}-hl" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off">${escapeHtml(value)}</textarea>
    </div>
  `;
}

function renderCopyBtn(targetId: string, label = "Copy"): string {
  return `<button class="copy-btn" data-copy-target="${targetId}">${escapeHtml(label)}</button>`;
}

function buildIframeDoc(safeHtml: string, safeCss = "", theme: "dark" | "light" = "dark"): string {
  const bg = theme === "light" ? "#ffffff" : "#0f172a";
  const fg = theme === "light" ? "#0f172a" : "#f1f5f9";
  const link = theme === "light" ? "#4f46e5" : "#818cf8";
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  body { margin: 0; padding: 14px; font-family: system-ui, -apple-system, sans-serif; color: ${fg}; background: ${bg}; line-height: 1.5; }
  a[href] { color: ${link}; text-decoration: underline; }
  a:not([href]) { color: inherit; cursor: default; opacity: 0.72; }
  h2, h3 { margin: 0 0 8px; }
  p { margin: 0 0 8px; }
  p:last-child { margin-bottom: 0; }
  ${safeCss}
</style>
</head>
<body>${safeHtml}</body>
</html>`;
}

function renderRemovalList(notes: RemovalNote[]): string {
  if (notes.length === 0) {
    return `<div class="clean-note">Nothing needed cleaning — everything here passed as-is.</div>`;
  }
  return `
    <ul class="removal-list">
      ${notes
        .map(
          (n) => `
          <li>
            <code class="removal-item">${escapeHtml(n.item)}</code>
            <span>${escapeHtml(n.reason)}</span>
          </li>
        `,
        )
        .join("")}
    </ul>
  `;
}

function renderFriendlyErrorBox(err: unknown): string {
  const info = explainError(err);
  return `
    <div class="pane-header">
      <span class="pane-title">Blocked before running</span>
      <span class="badge danger">${escapeHtml(info.headline)}</span>
    </div>
    <pre class="output-box error mono">${escapeHtml(info.message)}${info.loc ? `\n${escapeHtml(info.loc)}` : ""}</pre>
    <p class="helper-note">${escapeHtml(info.tip)}</p>
    <p class="helper-note muted">Error code: <code>${escapeHtml(info.code)}</code></p>
  `;
}

function parseMaxLength(raw: string): number | undefined {
  const num = Number(raw.trim());
  return raw.trim() && Number.isInteger(num) && num > 0 ? num : undefined;
}

function getActivePresetKind(): "safe" | "attack" | null {
  if (state.tab === "html") {
    return HTML_PRESETS.find((p) => p.id === state.activePresets.html)?.kind ?? null;
  }
  if (state.tab === "fn") {
    return FN_PRESETS.find((p) => p.id === state.activePresets.fn)?.kind ?? null;
  }
  if (state.tab === "css") {
    return CSS_PRESETS.find((p) => p.id === state.activePresets.css)?.kind ?? null;
  }
  return UI_PRESETS.find((p) => p.id === state.activePresets.ui)?.kind ?? null;
}

function renderInputKindBadge(): string {
  const kind = getActivePresetKind();
  if (kind === "attack") {
    return `<span class="badge danger" id="input-kind-badge">⚠ Risky</span>`;
  }
  if (kind === "safe") {
    return `<span class="badge ok" id="input-kind-badge">✓ Safe</span>`;
  }
  return `<span id="input-kind-badge"></span>`;
}

function syncInputKindBadge(): void {
  const el = document.getElementById("input-kind-badge");
  if (el) {
    el.outerHTML = renderInputKindBadge();
  }
}

function renderFnOutput(): string {
  const t0 = performance.now();
  try {
    const maxCodeLength = parseMaxLength(state.fn.maxCodeLength);
    const compiled = pureCompileFn<(...args: unknown[]) => unknown>(state.fn.code, {
      allowRandom: state.fn.allowRandom,
      cache: fnCache,
      limits: maxCodeLength !== undefined ? { maxCodeLength } : undefined,
    });
    const parseMs = performance.now() - t0;

    let args: unknown[];
    try {
      const parsed = JSON.parse(state.fn.args || "[]") as unknown;
      if (!Array.isArray(parsed)) {
        throw new Error("Wrap your inputs in square brackets, like [120, 0.25].");
      }
      args = parsed;
    } catch (jsonErr) {
      return `
        <div class="pane-header">
          <span class="pane-title">Answer</span>
          <span class="badge warn">Fix input JSON</span>
        </div>
        <pre class="output-box error">${escapeHtml((jsonErr as Error).message)}</pre>
        <p class="helper-note">Example: <code>[120, 0.25]</code> passes two arguments to your function.</p>
      `;
    }

    const t1 = performance.now();
    const result = compiled.fn(...args);
    const execMs = performance.now() - t1;
    const r = compiled.report;

    const methodChips =
      r.usedMethods.length > 0
        ? r.usedMethods.map((m) => `<span class="chip mono">${escapeHtml(m)}</span>`).join("")
        : `<span class="chip">None needed</span>`;

    return `
      <div class="pane-header">
        <span class="pane-title">Answer</span>
        <div class="header-actions">${renderCopyBtn("out-fn-json")}<span class="badge ok">Safe to run</span></div>
      </div>
      <pre class="output-box mono" id="out-fn-json">${highlightCode(JSON.stringify(result, null, 2) ?? String(result), "json")}</pre>
      <p class="helper-note">Evaluated by the pure AST interpreter without <code>eval</code> or <code>new Function</code>.</p>
      <div class="metrics-grid">
        <div class="metric"><div class="metric-k">Parse / cache</div><div class="metric-v mono">${parseMs.toFixed(2)} ms</div></div>
        <div class="metric"><div class="metric-k">Run time</div><div class="metric-v mono">${execMs.toFixed(2)} ms</div></div>
        <div class="metric"><div class="metric-k">Complexity</div><div class="metric-v mono">${r.nodeCount} steps</div></div>
      </div>
      <div class="sub-group">
        <div class="pane-title">Inputs accepted</div>
        <div class="chips">${r.params.length ? r.params.map((p) => `<span class="chip ok mono">${escapeHtml(p)}</span>`).join("") : `<span class="chip">No inputs</span>`}</div>
      </div>
      <div class="sub-group">
        <div class="pane-title">Safe helpers used</div>
        <div class="chips">${methodChips}</div>
      </div>
    `;
  } catch (err) {
    return renderFriendlyErrorBox(err);
  }
}

function renderHtmlOutput(): string {
  const allowClasses = parseClassList(state.html.allowClasses);
  const maxCodeLength = parseMaxLength(state.html.maxCodeLength);
  const options = {
    allowLinks: state.html.allowLinks,
    allowClasses,
    allowProtocolRelative: state.html.allowProtocolRelative,
    strict: state.html.strict,
    limits: maxCodeLength !== undefined ? { maxCodeLength } : undefined,
  };
  try {
    const report = pureInspectHtml(state.html.input, options);
    const clean = pureParseHtml(state.html.input, options);
    const notes = explainHtmlReport(report);
    const badge = report.changed
      ? `<span class="badge ok">✓ Cleaned up</span>`
      : `<span class="badge ok">✓ Already clean</span>`;

    return `
      <div class="pane-header inline-badge">
        <span class="pane-title">Live preview</span>
        ${badge}
      </div>
      <iframe class="preview-frame" title="Sanitized HTML preview" sandbox="" srcdoc="${escapeHtml(buildIframeDoc(clean, "", state.theme))}"></iframe>
      <div class="pane-header">
        <span class="pane-title">Safe HTML output</span>
        ${renderCopyBtn("out-html-clean")}
      </div>
      <pre class="output-box mono" id="out-html-clean">${highlightCode(clean, "html")}</pre>
      <div class="sub-group">
        <div class="pane-title">Removed items (${notes.length})</div>
        ${renderRemovalList(notes)}
      </div>
    `;
  } catch (err) {
    return renderFriendlyErrorBox(err);
  }
}

function renderCssOutput(): string {
  const maxCodeLength = parseMaxLength(state.css.maxCodeLength);
  const options = {
    scope: state.css.scope.trim() || undefined,
    allowUrls: state.css.allowUrls,
    allowImportant: state.css.allowImportant,
    allowCustomProperties: state.css.allowCustomProperties,
    allowAtRules: state.css.allowMedia ? (["media"] as const) : [],
    strict: state.css.strict,
    limits: maxCodeLength !== undefined ? { maxCodeLength } : undefined,
  };
  try {
    const report = pureInspectCss(state.css.input, {
      ...options,
      allowAtRules: [...options.allowAtRules],
    });
    const clean = pureParseCss(state.css.input, {
      ...options,
      allowAtRules: [...options.allowAtRules],
    });
    const notes = explainCssReport(report);
    const badge = report.changed
      ? `<span class="badge ok">✓ Cleaned up</span>`
      : `<span class="badge ok">✓ Already clean</span>`;

    const scopeClass = state.css.scope.trim().startsWith(".")
      ? state.css.scope.trim().slice(1)
      : "";
    const previewHtml = `<div class="${escapeHtml(scopeClass)}"><div class="card"><span class="badge">Scoped style</span><h3 class="title">Your card stays contained</h3><p class="body muted">The rest of your app is completely untouched.</p></div></div>`;

    return `
      <div class="pane-header inline-badge">
        <span class="pane-title">Live preview</span>
        ${badge}
      </div>
      <iframe class="preview-frame" title="Sanitized CSS preview" sandbox="" srcdoc="${escapeHtml(buildIframeDoc(previewHtml, clean, state.theme))}"></iframe>
      <div class="pane-header">
        <span class="pane-title">Safe CSS output</span>
        ${renderCopyBtn("out-css-clean")}
      </div>
      <pre class="output-box mono" id="out-css-clean">${clean ? highlightCode(clean, "css") : escapeHtml("(Everything was removed because no safe rules remained.)")}</pre>
      <div class="sub-group">
        <div class="pane-title">Removed items (${notes.length})</div>
        ${renderRemovalList(notes)}
      </div>
    `;
  } catch (err) {
    return renderFriendlyErrorBox(err);
  }
}

function renderUiOutput(): string {
  try {
    const allowClasses = parseClassList(state.ui.allowClasses);
    const input = {
      html: state.ui.html,
      css: state.ui.css,
      fn: state.ui.fn,
    };
    const options = {
      allowClasses,
      scope: state.ui.scope.trim() || undefined,
    };

    const report = pureInspectUi(input, options);
    const ui = pureParseUi<(...args: unknown[]) => Record<string, unknown>>(input, options);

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

    const notes: RemovalNote[] = [
      ...(report.html ? explainHtmlReport(report.html) : []),
      ...(report.css ? explainCssReport(report.css) : []),
    ];

    const badge = report.changed
      ? `<span class="badge ok">✓ Cleaned up &amp; safe</span>`
      : `<span class="badge ok">✓ All three safe</span>`;

    return `
      <div class="pane-header inline-badge">
        <span class="pane-title">Live preview</span>
        ${badge}
      </div>
      <iframe class="preview-frame preview-tall" title="Combined safe UI preview" sandbox="" srcdoc="${escapeHtml(buildIframeDoc(wrapped, ui.css ?? "", state.theme))}"></iframe>
      <div class="pane-header">
        <span class="pane-title">Result from your function</span>
        ${renderCopyBtn("out-ui-data")}
      </div>
      <pre class="output-box mono compact-box" id="out-ui-data">${highlightCode(JSON.stringify(model, null, 2), "json")}</pre>
      <div class="sub-group">
        <div class="pane-title">Removed items (${notes.length})</div>
        ${renderRemovalList(notes)}
      </div>
    `;
  } catch (err) {
    return renderFriendlyErrorBox(err);
  }
}

function updateSnippet(): void {
  const snippetEl = document.getElementById("snippet-code");
  if (snippetEl) {
    snippetEl.innerHTML = highlightCode(buildCodeSnippet(state), "js");
  }
}

function attachCopyHandlers(root: ParentNode): void {
  for (const btn of root.querySelectorAll<HTMLButtonElement>("[data-copy-target]")) {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.copyTarget;
      const target = targetId ? document.getElementById(targetId) : null;
      if (!target) {
        return;
      }
      const original = btn.textContent ?? "Copy";
      navigator.clipboard?.writeText(target.textContent ?? "");
      btn.textContent = "Copied!";
      setTimeout(() => {
        btn.textContent = original;
      }, 1500);
    });
  }
}

function updateOutput(): void {
  const outputEl = document.getElementById("output-pane");
  if (!outputEl) {
    return;
  }
  if (state.tab === "html") {
    outputEl.innerHTML = renderHtmlOutput();
  } else if (state.tab === "fn") {
    outputEl.innerHTML = renderFnOutput();
  } else if (state.tab === "css") {
    outputEl.innerHTML = renderCssOutput();
  } else {
    outputEl.innerHTML = renderUiOutput();
  }
  attachCopyHandlers(outputEl);
  updateSnippet();
}

function getActivePresetDescription(): string {
  if (state.tab === "html") {
    return (
      HTML_PRESETS.find((p) => p.id === state.activePresets.html)?.description ??
      "Editing custom HTML. Changes clean up and preview as you type."
    );
  }
  if (state.tab === "fn") {
    return (
      FN_PRESETS.find((p) => p.id === state.activePresets.fn)?.description ??
      "Editing a custom function. Pure Parser validates it before running."
    );
  }
  if (state.tab === "css") {
    return (
      CSS_PRESETS.find((p) => p.id === state.activePresets.css)?.description ??
      "Editing custom CSS. Only safe visual properties stay."
    );
  }
  return (
    UI_PRESETS.find((p) => p.id === state.activePresets.ui)?.description ??
    "Editing all three together with one shared class list and scope."
  );
}

function renderPresets(): string {
  type PresetItem = { id: string; label: string; kind: "safe" | "attack" };
  let items: PresetItem[] = [];
  let attr = "data-html-preset";
  let selectedId = state.activePresets.html;

  if (state.tab === "html") {
    items = HTML_PRESETS;
    attr = "data-html-preset";
    selectedId = state.activePresets.html;
  } else if (state.tab === "fn") {
    items = FN_PRESETS;
    attr = "data-fn-preset";
    selectedId = state.activePresets.fn;
  } else if (state.tab === "css") {
    items = CSS_PRESETS;
    attr = "data-css-preset";
    selectedId = state.activePresets.css;
  } else {
    items = UI_PRESETS;
    attr = "data-ui-preset";
    selectedId = state.activePresets.ui;
  }

  const renderGroup = (list: PresetItem[]) =>
    list
      .map(
        (p) =>
          `<button class="preset-btn ${p.kind} ${selectedId === p.id ? "is-selected" : ""}" ${attr}="${p.id}">${escapeHtml(p.label)}</button>`,
      )
      .join("");

  const safeItems = items.filter((p) => p.kind === "safe");
  const riskyItems = items.filter((p) => p.kind === "attack");

  return `
    <div class="presets-groups">
      ${
        riskyItems.length
          ? `<div class="preset-group"><span class="presets-title">Risky code examples:</span>${renderGroup(riskyItems)}</div>`
          : ""
      }
      ${
        safeItems.length
          ? `<div class="preset-group"><span class="presets-title">Safe code examples:</span>${renderGroup(safeItems)}</div>`
          : ""
      }
    </div>
    <p class="preset-desc"><strong class="preset-desc-label">What pure-parse does:</strong> ${escapeHtml(getActivePresetDescription())}</p>
  `;
}

function renderInputPane(): string {
  if (state.tab === "html") {
    return `
      <div class="pane-header inline-badge">
        <span class="pane-title">Input HTML</span>
        ${renderInputKindBadge()}
      </div>
      ${renderCodeEditor("html-input", state.html.input, "html")}
      <div class="options-bar">
        <label title="Keep clickable <a> links when they use https:// or mailto:">
          <input type="checkbox" id="html-links" ${state.html.allowLinks ? "checked" : ""}/> Allow safe links
        </label>
        <label title="Allow links like //example.com that omit http: or https:">
          <input type="checkbox" id="html-proto" ${state.html.allowProtocolRelative ? "checked" : ""}/> Allow // links
        </label>
        <label title="Throw an error instead of silently removing bad tags or links">
          <input type="checkbox" id="html-strict" ${state.html.strict ? "checked" : ""}/> Strict mode (throw)
        </label>
        <label class="grow" title="Comma-separated CSS class names allowed on HTML tags">
          Allowed classes
          <input type="text" id="html-classes" class="text-input fluid mono" value="${escapeHtml(state.html.allowClasses)}" placeholder="e.g. card, title"/>
        </label>
        <label title="Maximum input HTML length in characters (default: 200000)">
          Max length
          <input type="number" id="html-max-len" class="text-input max-len-input mono" min="1" value="${escapeHtml(state.html.maxCodeLength)}"/>
        </label>
      </div>
    `;
  }
  if (state.tab === "fn") {
    return `
      <div class="pane-header inline-badge">
        <span class="pane-title">Input JS function</span>
        ${renderInputKindBadge()}
        <span class="chip mono">no eval</span>
      </div>
      ${renderCodeEditor("fn-code", state.fn.code, "js")}
      <div class="pane-header">
        <span class="pane-title">Inputs (JSON array)</span>
      </div>
      ${renderCodeEditor("fn-args", state.fn.args, "json", true)}
      <div class="options-bar">
        <label title="Off by default so the same input always gives the same output">
          <input type="checkbox" id="fn-random" ${state.fn.allowRandom ? "checked" : ""}/> Allow Math.random()
        </label>
        <label title="Maximum JS source length in characters (default: 10000)">
          Max length
          <input type="number" id="fn-max-len" class="text-input max-len-input mono" min="1" value="${escapeHtml(state.fn.maxCodeLength)}"/>
        </label>
      </div>
    `;
  }
  if (state.tab === "css") {
    return `
      <div class="pane-header inline-badge">
        <span class="pane-title">Input CSS</span>
        ${renderInputKindBadge()}
      </div>
      ${renderCodeEditor("css-input", state.css.input, "css")}
      <div class="options-bar">
        <label title="Prefixes every rule so styles stay inside this container">
          Scope prefix
          <input type="text" id="css-scope" class="text-input mono" value="${escapeHtml(state.css.scope)}" placeholder=".pp-card"/>
        </label>
        <label title="Maximum CSS source length in characters (default: 50000)">
          Max length
          <input type="number" id="css-max-len" class="text-input max-len-input mono" min="1" value="${escapeHtml(state.css.maxCodeLength)}"/>
        </label>
        <label title="Allow responsive @media queries">
          <input type="checkbox" id="css-media" ${state.css.allowMedia ? "checked" : ""}/> Allow @media
        </label>
        <label title="Allow https:// inside url(...)">
          <input type="checkbox" id="css-urls" ${state.css.allowUrls ? "checked" : ""}/> Allow url()
        </label>
        <label title="Allow !important declarations">
          <input type="checkbox" id="css-important" ${state.css.allowImportant ? "checked" : ""}/> Allow !important
        </label>
        <label title="Allow custom --variables and var()">
          <input type="checkbox" id="css-vars" ${state.css.allowCustomProperties ? "checked" : ""}/> Allow --vars
        </label>
        <label title="Throw an error instead of dropping blocked rules">
          <input type="checkbox" id="css-strict" ${state.css.strict ? "checked" : ""}/> Strict mode
        </label>
      </div>
    `;
  }
  return `
    <p class="helper-note ui-intro">
      Parse HTML, CSS, and a JS function together. Placeholders like <code>{{name}}</code> and <code>{{score}}</code> fill from the function return value.
    </p>
    <div class="pane-title">HTML template</div>
    ${renderCodeEditor("ui-html", state.ui.html, "html", true)}
    <div class="pane-title">CSS styles</div>
    ${renderCodeEditor("ui-css", state.ui.css, "css", true)}
    <div class="pane-title">JS helper function</div>
    ${renderCodeEditor("ui-fn", state.ui.fn, "js", true)}
    <div class="options-bar">
      <label class="grow" title="One class list applied to both HTML and CSS">
        Allowed classes
        <input type="text" id="ui-classes" class="text-input fluid mono" value="${escapeHtml(state.ui.allowClasses)}" placeholder="card, badge, title"/>
      </label>
      <label title="Container prefix added to every CSS rule">
        Scope
        <input type="text" id="ui-scope" class="text-input mono" value="${escapeHtml(state.ui.scope)}" placeholder=".pp-demo"/>
      </label>
      <label class="grow full-row" title="JSON array passed to the JS helper function">
        Inputs (JSON)
        <input type="text" id="ui-args" class="text-input fluid mono" value="${escapeHtml(state.ui.args)}"/>
      </label>
    </div>
  `;
}

function resetCurrentTab(): void {
  if (state.tab === "html") {
    const p = HTML_PRESETS[0]!;
    state.activePresets.html = p.id;
    state.html = {
      input: p.html,
      allowLinks: p.allowLinks ?? true,
      allowClasses: p.allowClasses ?? "card",
      allowProtocolRelative: false,
      strict: false,
      maxCodeLength: "200000",
    };
  } else if (state.tab === "fn") {
    const p = FN_PRESETS[0]!;
    state.activePresets.fn = p.id;
    state.fn = { code: p.code, args: p.args, allowRandom: false, maxCodeLength: "10000" };
  } else if (state.tab === "css") {
    const p = CSS_PRESETS[0]!;
    state.activePresets.css = p.id;
    state.css = {
      input: p.css,
      scope: p.scope ?? ".pp-card",
      allowUrls: false,
      allowImportant: false,
      allowCustomProperties: false,
      allowMedia: false,
      strict: false,
      maxCodeLength: "50000",
    };
  } else {
    const p = UI_PRESETS[0]!;
    state.activePresets.ui = p.id;
    state.ui = {
      html: p.html,
      css: p.css,
      fn: p.fn,
      args: p.args,
      allowClasses: p.allowClasses,
      scope: p.scope,
    };
  }
  render();
}

const QUICK_START_CODE = `import { pureParseFn, pureParseHtml, pureParseCss } from "@samirdamle/pure-parser";

const calcDiscount = pureParseFn("(price, off = 0.2) => Math.round(price * (1 - off))");
console.log(calcDiscount(120)); // 96

const safeHtml = pureParseHtml('<p onclick="alert(1)">Hello <strong>friend</strong></p>');
// "<p>Hello <strong>friend</strong></p>"

const safeCss = pureParseCss(".card { color: indigo; position: fixed; }", { scope: ".widget" });
// ".widget .card { color: indigo; }"`;

function render(): void {
  const app = document.getElementById("app")!;
  document.documentElement.setAttribute("data-theme", state.theme);

  app.innerHTML = `
    <header class="topbar">
      <div class="container topbar-inner">
        <a class="brand" href="#">
          <span class="brand-mark">{ 👌 }</span>
          <span>pure-parser</span>
          <span class="version-pill mono">v0.5.0</span>
        </a>
        <nav class="nav-actions" aria-label="Primary navigation">
          <a class="nav-link" href="#why">Why use it</a>
          <a class="nav-link" href="#quickstart">Quick start</a>
          <a class="nav-link" href="https://github.com/samirdamle/pure-parser#readme" target="_blank" rel="noreferrer">Docs</a>
          <a class="nav-link" href="https://github.com/samirdamle/pure-parser" target="_blank" rel="noreferrer">GitHub</a>
          <button class="icon-btn" id="theme-toggle" aria-label="Switch color theme" title="Switch color theme"><span class="theme-icon" aria-hidden="true">${state.theme === "dark" ? "☀️" : "🌙"}</span><span class="theme-label">${state.theme === "dark" ? "Light mode" : "Dark mode"}</span></button>
        </nav>
      </div>
    </header>

    <main class="container">
      <section class="hero">
        <h1>Convert JS, HTML, and CSS text into safe, executable code.</h1>
        <ul class="hero-points">
          <li>Parse AI-generated JavaScript code with confidence</li>
          <li>Let users paste their HTML and CSS for templates and styles</li>
        </ul>
        <div class="hero-actions">
          <div class="install-bar mono">
            <span id="install-cmd">npm install @samirdamle/pure-parser</span>
            ${renderCopyBtn("install-cmd")}
          </div>
          <a class="secondary-cta" href="#quickstart">Quick start</a>
        </div>
      </section>

      <section class="playground" id="playground">
        <div class="tab-bar">
          <div class="tabs" role="tablist">
            <button class="tab-btn ${state.tab === "html" ? "active" : ""}" data-tab="html" role="tab" aria-selected="${state.tab === "html"}">HTML</button>
            <button class="tab-btn ${state.tab === "fn" ? "active" : ""}" data-tab="fn" role="tab" aria-selected="${state.tab === "fn"}">JS function</button>
            <button class="tab-btn ${state.tab === "css" ? "active" : ""}" data-tab="css" role="tab" aria-selected="${state.tab === "css"}">CSS</button>
            <button class="tab-btn ${state.tab === "ui" ? "active" : ""}" data-tab="ui" role="tab" aria-selected="${state.tab === "ui"}">All three</button>
          </div>
          <div class="toolbar-right">
            <button class="copy-btn toolbar-btn" id="reset-tab">Reset</button>
            <button class="copy-btn toolbar-btn" id="share-link">Share link</button>
          </div>
        </div>
        <div class="presets-row">${renderPresets()}</div>
        <div class="panes">
          <div class="pane">
            ${renderInputPane()}
            <div class="run-row">
              <button class="run-btn" id="run-now">Run now</button>
            </div>
          </div>
          <div class="pane" id="output-pane"></div>
        </div>
        <div class="snippet-panel">
          <div class="pane-header">
            <span class="pane-title">Use this in your app</span>
            <div class="header-actions">
              ${renderCopyBtn("snippet-code", "Copy code")}
              <button class="copy-btn" id="toggle-snippet">${state.snippetOpen ? "Hide" : "Show"}</button>
            </div>
          </div>
          ${state.snippetOpen ? `<pre class="output-box mono snippet-box" id="snippet-code"></pre>` : ""}
        </div>
      </section>

      <section class="content-section" id="why">
        <div class="section-head">
          <h2>Compare with <code>eval</code>, regex, and DOMPurify</h2>
          <p>Handle JS functions, HTML templates, and scoped CSS with one package and shared rules.</p>
        </div>
        <div class="table-wrap">
          <table class="compare-table">
            <thead>
              <tr>
                <th>What you care about</th>
                <th><code>eval</code> / regex</th>
                <th>DOMPurify alone</th>
                <th>pure-parser</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Works under strict CSP (no <code>unsafe-eval</code>)</td>
                <td class="cell-no">No</td>
                <td class="cell-muted">HTML only</td>
                <td class="cell-yes">Yes, everywhere</td>
              </tr>
              <tr>
                <td>Runs safe user JS formulas</td>
                <td class="cell-no">Unsafe</td>
                <td class="cell-no">No</td>
                <td class="cell-yes">Yes, pure AST</td>
              </tr>
              <tr>
                <td>Cleans HTML and CSS with one class list</td>
                <td class="cell-no">Fragile</td>
                <td class="cell-muted">HTML only</td>
                <td class="cell-yes">Yes, built in</td>
              </tr>
              <tr>
                <td>Stops infinite loops and huge payloads</td>
                <td class="cell-no">Freezes tab</td>
                <td class="cell-muted">N/A</td>
                <td class="cell-yes">Built-in limits</td>
              </tr>
              <tr>
                <td>Flags risky input without false alarms on <code>&lt;br/&gt;</code> or <code>&amp;</code></td>
                <td class="cell-no">No</td>
                <td class="cell-muted">Strip only</td>
                <td class="cell-yes">Yes, strict mode</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="content-section" id="quickstart">
        <div class="section-head">
          <h2>Quick start</h2>
          <p>Install the package. Import only the parser you need.</p>
        </div>
        <div class="steps-grid">
          <div class="step-card">
            <h3>1. Install</h3>
            <p>Works in Node 22+ and modern browsers.</p>
            <div class="mini-code mono">npm install @samirdamle/pure-parser</div>
          </div>
          <div class="step-card">
            <h3>2. Import</h3>
            <ul class="import-list mono">
              <li><span>/fn</span><small>Pure JS functions</small></li>
              <li><span>/html</span><small>Clean HTML (no acorn)</small></li>
              <li><span>/css</span><small>Scoped CSS (no acorn)</small></li>
              <li><span>(root)</span><small>All three + pureParseUi</small></li>
            </ul>
          </div>
          <div class="step-card">
            <h3>3. Parse and run</h3>
            <p>Use <code>pureParse*</code> to convert text. Use <code>pureInspect*</code> to see removed items.</p>
            <div class="step-links">
              <a href="https://github.com/samirdamle/pure-parser/tree/main/examples" target="_blank" rel="noreferrer">Examples →</a>
              <a href="https://github.com/samirdamle/pure-parser#readme" target="_blank" rel="noreferrer">Docs →</a>
            </div>
          </div>
        </div>
        <div class="quickstart-code-wrap">
          <div class="pane-header">
            <span class="pane-title">Starter code</span>
            ${renderCopyBtn("quickstart-code")}
          </div>
          <pre class="output-box mono" id="quickstart-code">${highlightCode(QUICK_START_CODE, "js")}</pre>
        </div>
        <div class="honest-box">
          <h3>What Pure Parser does not do</h3>
          <p>
            Pure Parser handles pure arrow functions, presentation HTML, and scoped CSS. It does not run multi-file Node apps, async network calls, or arbitrary npm packages. Use a container or microVM for full backend workloads.
          </p>
        </div>
      </section>

      <footer class="footer">
        <span>MIT License · Made by Samir Damle</span>
        <span>
          <a href="https://github.com/samirdamle/pure-parser#readme" target="_blank" rel="noreferrer">README</a> ·
          <a href="https://github.com/samirdamle/pure-parser/tree/main/examples" target="_blank" rel="noreferrer">Examples</a> ·
          <a href="https://github.com/samirdamle/pure-parser/blob/main/SECURITY.md" target="_blank" rel="noreferrer">Security</a> ·
          <a href="https://github.com/samirdamle/pure-parser/tree/main/docs/adr" target="_blank" rel="noreferrer">Design notes</a> ·
          <a href="https://github.com/samirdamle/pure-parser/blob/main/CHANGELOG.md" target="_blank" rel="noreferrer">Changelog</a>
        </span>
      </footer>
    </main>
  `;

  updateOutput();
  bindEvents();
}

function bindEvents(): void {
  attachCopyHandlers(document);

  document.getElementById("theme-toggle")?.addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    render();
  });

  document.getElementById("toggle-snippet")?.addEventListener("click", () => {
    state.snippetOpen = !state.snippetOpen;
    render();
  });

  document.getElementById("reset-tab")?.addEventListener("click", resetCurrentTab);

  document.getElementById("share-link")?.addEventListener("click", (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const hash = encodeStateHash();
    if (hash.length > MAX_HASH_LENGTH) {
      btn.textContent = "Too large";
      setTimeout(() => {
        btn.textContent = "Share link";
      }, 1800);
      return;
    }
    window.history.replaceState(null, "", hash);
    navigator.clipboard?.writeText(window.location.href);
    btn.textContent = "Link copied!";
    setTimeout(() => {
      btn.textContent = "Share link";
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
        state.activePresets.fn = preset.id;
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
        state.activePresets.html = preset.id;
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
        state.activePresets.css = preset.id;
        state.css.input = preset.css;
        state.css.scope = preset.scope ?? ".pp-card";
        render();
      }
    });
  }

  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-ui-preset]")) {
    btn.addEventListener("click", () => {
      const preset = UI_PRESETS.find((p) => p.id === btn.dataset.uiPreset);
      if (preset) {
        state.activePresets.ui = preset.id;
        state.ui = {
          html: preset.html,
          css: preset.css,
          fn: preset.fn,
          args: preset.args,
          allowClasses: preset.allowClasses,
          scope: preset.scope,
        };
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
    state.activePresets.fn = "";
    state.fn.code = v;
    syncInputKindBadge();
  });
  bindText("fn-args", (v) => {
    state.fn.args = v;
  });
  bindText("fn-max-len", (v) => {
    state.fn.maxCodeLength = v;
  });
  bindCheck("fn-random", (c) => {
    state.fn.allowRandom = c;
  });

  bindText("html-input", (v) => {
    state.activePresets.html = "";
    state.html.input = v;
    syncInputKindBadge();
  });
  bindText("html-classes", (v) => {
    state.html.allowClasses = v;
  });
  bindText("html-max-len", (v) => {
    state.html.maxCodeLength = v;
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
    state.activePresets.css = "";
    state.css.input = v;
    syncInputKindBadge();
  });
  bindText("css-scope", (v) => {
    state.css.scope = v;
  });
  bindText("css-max-len", (v) => {
    state.css.maxCodeLength = v;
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
    state.activePresets.ui = "";
    state.ui.html = v;
  });
  bindText("ui-css", (v) => {
    state.activePresets.ui = "";
    state.ui.css = v;
  });
  bindText("ui-fn", (v) => {
    state.activePresets.ui = "";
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
