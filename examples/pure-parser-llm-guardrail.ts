import {
  compilePureFn,
  createPureFnCache,
  inspectPureUi,
  PureParseError,
  parsePureUi,
} from "@samirdamle/pure-parser";

// Minimal Standard Schema / Zod-compatible validator interface (zero runtime deps)
interface SchemaLike<T> {
  parse(value: unknown): T;
}

const orderSchema: SchemaLike<{
  discount: number;
  items: Array<{ price: number; active: boolean }>;
}> = {
  parse(value) {
    if (typeof value !== "object" || value === null) {
      throw new Error("Expected order object");
    }
    const obj = value as Record<string, unknown>;
    if (typeof obj.discount !== "number" || !Array.isArray(obj.items)) {
      throw new Error("Invalid order shape");
    }
    return value as { discount: number; items: Array<{ price: number; active: boolean }> };
  },
};

const totalSchema: SchemaLike<number> = {
  parse(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new Error("Result must be a finite non-negative number");
    }
    return value;
  },
};

// Shared bounded AST cache avoids re-parsing repeated LLM-generated formulas
const cache = createPureFnCache({ maxEntries: 128 });

function compileLlmOrderFormula(untrustedCode: string) {
  const { fn, report } = compilePureFn<
    (order: { discount: number; items: Array<{ price: number; active: boolean }> }) => number
  >(untrustedCode, {
    cache,
    limits: { maxSteps: 2_000, maxAstDepth: 32 },
    validateArgs: (args) => [orderSchema.parse(args[0])],
    validateResult: (result) => totalSchema.parse(result),
  });

  if (report.usesRandom) {
    throw new PureParseError("Non-deterministic formulas are disallowed", "DISALLOWED_CALL");
  }

  return fn;
}

const safeCalc = compileLlmOrderFormula(`
  (order) => {
    const subtotal = order.items
      .filter((item) => item.active)
      .reduce((sum, item) => sum + item.price, 0);
    return Math.round(subtotal * (1 - order.discount));
  }
`);

safeCalc({
  discount: 0.1,
  items: [
    { price: 50, active: true },
    { price: 20, active: false },
  ],
}); // 45

// Validate an entire LLM-generated UI card bundle under one shared policy:
const llmCard = {
  html: `<div class="card"><h3 class="title">Summary</h3><p>Total due</p></div>`,
  css: `.card { padding: 16px; border-radius: 12px; } .title { font-weight: 700; }`,
  fn: `(order) => order.items.length`,
};

const uiPolicy = { allowClasses: ["card", "title"], scope: ".llm-slot" } as const;
const inspection = inspectPureUi(llmCard, uiPolicy);
if (!inspection.changed) {
  const verified = parsePureUi<(order: { items: unknown[] }) => number>(llmCard, uiPolicy);
  void verified;
}
