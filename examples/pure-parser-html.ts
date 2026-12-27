import { inspectPureHtml, pureParser } from "@samirdamle/pure-parser";

// Strips unsafe tags, event handlers, and CSS classes by default:
const safeHtml = pureParser.html(
  `<div class="fixed inset-0"><p onclick="alert(1)">Hello <b>world</b></p><script>evil()</script></div>`,
);
// => '<div><p>Hello <b>world</b></p></div>'

// Opt in to specific CSS classes and hardened links:
const articleHtml = pureParser.html(
  `<p class="prose lead"><a href="https://example.com" target="_blank">Read more</a></p>`,
  { allowLinks: true, allowClasses: ["prose"] },
);
// => '<p class="prose"><a href="https://example.com" rel="noopener noreferrer nofollow">Read more</a></p>'

// Inspect removed content without false positives on benign formatting:
const report = inspectPureHtml(`<p>a & b</p><script>evil()</script>`, { allowLinks: true });
// report.removedTags => ["script"], report.changed => true
void safeHtml;
void articleHtml;
void report;

// Strict mode throws PureParseError(code: "UNSAFE_HTML") on policy violations:
pureParser.html(`<p>Hello</p><script>evil()</script>`, { strict: true });
