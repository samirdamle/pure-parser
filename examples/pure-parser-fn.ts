import { pureParser } from "pure-parser";

const calculateDiscount = pureParser.fn<(price: number, isVip: boolean) => number>(
  `(price, isVip) => {
    const rate = isVip ? 0.2 : 0.05;
    return Math.round(price * (1 - rate));
  }`
);

calculateDiscount(100, true); // 80

// ❌ Throws PureParseError on any impure or unsafe syntax:
pureParser.fn(`(x) => { while (true) {} return x; }`); // Disallowed syntax: WhileStatement
pureParser.fn(`(x) => fetch("/api/steal")`);           // Disallowed CallExpression
pureParser.fn(`(x) => x.constructor.constructor("return process")()`); // Blocked property
