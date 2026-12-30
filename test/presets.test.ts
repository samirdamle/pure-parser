import { describe, expect, it } from "vitest";
import {
  CSS_POLICY_PRESETS,
  createCssPolicy,
  createHtmlPolicy,
  HTML_POLICY_PRESETS,
  PureParseError,
  parsePureCss,
  parsePureHtml,
} from "../src/index";

describe("HTML named policy presets", () => {
  it("strict preset throws on disallowed HTML and accepts clean markup", () => {
    expect(parsePureHtml("<p>Hello <strong>world</strong></p>", HTML_POLICY_PRESETS.strict)).toBe(
      "<p>Hello <strong>world</strong></p>",
    );
    expect(() => parsePureHtml('<p onclick="alert(1)">Hi</p>', HTML_POLICY_PRESETS.strict)).toThrow(
      PureParseError,
    );
  });

  it("markdown preset keeps safe links, drops classes and scripts", () => {
    const out = parsePureHtml(
      '<p class="fixed inset-0"><a href="https://example.com">Docs</a><script>x()</script></p>',
      HTML_POLICY_PRESETS.markdown,
    );
    expect(out).toBe(
      '<p><a href="https://example.com" rel="noopener noreferrer nofollow">Docs</a></p>',
    );
  });

  it("card preset preserves safe card classes while stripping dangerous utility classes", () => {
    const out = parsePureHtml(
      '<div class="card fixed inset-0 z-50"><h2 class="title">Hi</h2><p class="body">Text</p></div>',
      HTML_POLICY_PRESETS.card,
    );
    expect(out).toBe('<div class="card"><h2 class="title">Hi</h2><p class="body">Text</p></div>');
  });

  it("email preset keeps safe links and presentation tags without classes", () => {
    const out = parsePureHtml(
      '<div class="wrapper"><p>Hi <a href="mailto:hi@example.com">Email</a></p><form></form></div>',
      HTML_POLICY_PRESETS.email,
    );
    expect(out).toBe(
      '<div><p>Hi <a href="mailto:hi@example.com" rel="noopener noreferrer nofollow">Email</a></p></div>',
    );
  });

  it("createHtmlPolicy merges overrides without mutating base preset", () => {
    const opts = createHtmlPolicy("markdown", { strict: true });
    expect(opts.allowLinks).toBe(true);
    expect(opts.strict).toBe(true);
    expect(HTML_POLICY_PRESETS.markdown.strict).toBeUndefined();
    expect(() => parsePureHtml("<script>1</script>", opts)).toThrow(PureParseError);
  });
});

describe("CSS named policy presets", () => {
  it("strict preset throws on disallowed CSS and accepts clean presentation rules", () => {
    const clean = parsePureCss(".box { color: navy; padding: 8px; }", CSS_POLICY_PRESETS.strict);
    expect(clean).toContain("color: navy");
    expect(() => parsePureCss(".box { position: fixed; }", CSS_POLICY_PRESETS.strict)).toThrow(
      PureParseError,
    );
  });

  it("card preset scopes rules, allows matching semantic classes and @media, strips attacks", () => {
    const dirty = `
      @import url("https://evil.example/x.css");
      .card { padding: 16px; position: fixed; }
      .evil { color: red; }
      @media (min-width: 640px) { .title { font-size: 24px; } }
    `;
    const out = parsePureCss(dirty, CSS_POLICY_PRESETS.card);
    expect(out).toContain(".pp-card .card");
    expect(out).toContain("@media (min-width: 640px)");
    expect(out).not.toContain("@import");
    expect(out).not.toContain("position");
    expect(out).not.toContain(".evil");
  });

  it("email preset blocks global selectors, url(), and @media", () => {
    const dirty = `
      body { background: red; }
      @media (min-width: 600px) { p { font-size: 16px; } }
      p { color: #333; background-image: url("https://evil.example/t.png"); }
    `;
    const out = parsePureCss(dirty, CSS_POLICY_PRESETS.email);
    expect(out).toContain("color: #333");
    expect(out).not.toContain("body");
    expect(out).not.toContain("@media");
    expect(out).not.toContain("url(");
  });

  it("createCssPolicy merges overrides without mutating base preset", () => {
    const opts = createCssPolicy("card", { scope: ".my-widget", allowImportant: true });
    expect(opts.scope).toBe(".my-widget");
    expect(opts.allowImportant).toBe(true);
    expect(CSS_POLICY_PRESETS.card.scope).toBe(".pp-card");
    expect(CSS_POLICY_PRESETS.card.allowImportant).toBe(false);

    const out = parsePureCss(".card { color: indigo !important; }", opts);
    expect(out).toContain(".my-widget .card");
    expect(out).toContain("!important");
  });
});
