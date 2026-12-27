import { inspectPureCss, parsePureCss } from "@samirdamle/pure-parser/css";

// Strips @import, global selectors, position: fixed, url(), and !important by default:
const safeCss = parsePureCss(
  `
  @import url("https://evil.com/steal.css");
  body { background: red; }
  .card {
    color: oklch(0.2 0.02 250);
    padding: 16px;
    border-radius: 8px;
    position: fixed;
    z-index: 9999;
    font-weight: 600 !important;
  }
  `,
  { scope: ".pp-root" },
);
// => '.pp-root .card {\n    color: oklch(0.2 0.02 250);\n    padding: 16px;\n    border-radius: 8px;\n    font-weight: 600\n}'

const report = inspectPureCss(`.card { color: red; position: fixed; }`);
// report.removedProperties => [{ selector: ".card", property: "position", reason: "disallowed property" }]
void safeCss;
void report;
