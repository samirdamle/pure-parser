/**
 * Example: React / Next.js Server Component helper for safely rendering
 * untrusted AI-generated card HTML and scoped CSS with shared class policies.
 */
import { pureInspectUi, pureParseUi } from "@samirdamle/pure-parser";

const CARD_CLASSES = ["card", "badge", "title", "body"] as const;

export interface SafeWidgetProps {
  html: string;
  css: string;
  scopeClass: string;
  removedCount: number;
}

export function prepareSafeWidget(
  rawHtml: string,
  rawCss: string,
  scopeClass = "pp-widget",
): SafeWidgetProps {
  const scope = `.${scopeClass}`;
  const report = pureInspectUi(
    { html: rawHtml, css: rawCss },
    {
      allowClasses: CARD_CLASSES,
      scope,
      html: { allowLinks: true },
    },
  );

  const sanitized = pureParseUi(
    { html: rawHtml, css: rawCss },
    {
      allowClasses: CARD_CLASSES,
      scope,
      html: { allowLinks: true },
    },
  );

  const removedCount =
    (report.html?.removedTags.length ?? 0) +
    (report.html?.removedAttributes.length ?? 0) +
    (report.html?.removedSchemes.length ?? 0) +
    (report.css?.removedAtRules.length ?? 0) +
    (report.css?.removedSelectors.length ?? 0) +
    (report.css?.removedProperties.length ?? 0) +
    (report.css?.removedValues.length ?? 0);

  return {
    html: sanitized.html ?? "",
    css: sanitized.css ?? "",
    scopeClass,
    removedCount,
  };
}

// Usage in a React component or Server Component:
//
// const widget = prepareSafeWidget(aiHtml, aiCss);
// return (
//   <div className={widget.scopeClass}>
//     <style>{widget.css}</style>
//     <div dangerouslySetInnerHTML={{ __html: widget.html }} />
//   </div>
// );

const demo = prepareSafeWidget(
  `<div class="card fixed inset-0"><h2 class="title" onclick="alert(1)">Hello</h2><script>evil()</script></div>`,
  `@import url("https://evil.example/x.css"); .card { padding: 16px; position: fixed; }`,
);
console.log(demo);
