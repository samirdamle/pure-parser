import { pureParser } from "@samirdamle/pure-parser";

const calculateDiscount = pureParser.fn<(price: number, isVip: boolean) => number>(
  `(price, isVip) => {
    const rate = isVip ? 0.2 : 0.05;
    return Math.round(price * (1 - rate));
  }`,
);

calculateDiscount(100, true); // 80

// Pure array, string, optional chaining, and nullish coalescing support:
const summarizeOrder = pureParser.fn<
  (order: { items?: Array<{ price: number; active: boolean }> }) => number
>(
  `(order) =>
    (order?.items ?? [])
      .filter((item) => item.active)
      .reduce((sum, item) => sum + item.price, 0)`,
);

summarizeOrder({
  items: [
    { price: 20, active: true },
    { price: 5, active: false },
  ],
}); // 20

// Throws PureParseError on impure, unsafe, or non-deterministic syntax:
pureParser.fn(`(x) => { while (true) {} return x; }`);
pureParser.fn(`(x) => fetch("/api/steal")`);
pureParser.fn(`() => process.env.SECRET`);
pureParser.fn(`() => Math.random()`);
