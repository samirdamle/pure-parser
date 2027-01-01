/**
 * Example: Edge runtime / Cloudflare Worker formula evaluator using
 * `@samirdamle/pure-parser/fn` (zero eval, zero unsafe-eval, zero Node APIs).
 */
import { PureParseError } from "@samirdamle/pure-parser";
import { compilePureFn, createPureFnCache } from "@samirdamle/pure-parser/fn";

const cache = createPureFnCache({ maxEntries: 256 });

export async function handleFormulaRequest(request: Request): Promise<Response> {
  let body: { code?: unknown; args?: unknown };
  try {
    body = (await request.json()) as { code?: unknown; args?: unknown };
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body.code !== "string" || !Array.isArray(body.args)) {
    return Response.json({ error: "Provide { code: string, args: unknown[] }" }, { status: 400 });
  }

  try {
    const compiled = compilePureFn<(...args: unknown[]) => unknown>(body.code, {
      cache,
      limits: {
        maxCodeLength: 2_000,
        maxSteps: 5_000,
        maxCallDepth: 8,
      },
    });
    const result = compiled.fn(...body.args);
    return Response.json({
      ok: true,
      result,
      params: compiled.report.params,
      nodeCount: compiled.report.nodeCount,
    });
  } catch (err) {
    if (err instanceof PureParseError) {
      return Response.json(
        { ok: false, code: err.code, message: err.message, loc: err.loc },
        { status: 400 },
      );
    }
    throw err;
  }
}

// In a Cloudflare Worker or Deno Deploy entrypoint:
// export default { fetch: handleFormulaRequest };
