import { pureParser } from "pure-parser";

const safeHtml = pureParser.html(
  `<div class="summary"><p onclick="alert(1)">Hello <b>world</b></p><script>evil()</script></div>`
);
// => '<div class="summary"><p>Hello <b>world</b></p></div>'

// Strict mode: throw instead of silently stripping disallowed tags
pureParser.html(`<p>Hello</p><script>evil()</script>`, { strict: true }); // Throws PureParseError
