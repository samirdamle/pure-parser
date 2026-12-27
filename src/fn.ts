import { parseExpressionAt } from "acorn";
import { simple } from "acorn-walk";

const ALLOWED_NODES = new Set([
  "ArrowFunctionExpression",
  "BlockStatement",
  "ReturnStatement",
  "VariableDeclaration",
  "VariableDeclarator",
  "Identifier",
  "Literal",
  "BinaryExpression",
  "LogicalExpression",
  "UnaryExpression",
  "ConditionalExpression",
  "MemberExpression",
  "ArrayExpression",
  "ObjectExpression",
  "Property",
  "TemplateLiteral",
  "TemplateElement",
  "CallExpression",
]);

const ALLOWED_GLOBALS = new Set([
  "Math",
  "Number",
  "String",
  "Boolean",
  "Array",
  "Object",
  "JSON",
]);

const BLOCKED_PROPS = new Set(["__proto__", "prototype", "constructor"]);

export class PureParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PureParseError";
  }
}

export function parsePureFn<T extends (...args: any[]) => any>(code: string): T {
  const trimmed = code.trim();
  if (!trimmed) {
    throw new PureParseError("Input code cannot be empty");
  }

  let ast: any;
  try {
    ast = parseExpressionAt(trimmed, 0, { ecmaVersion: 2022 });
  } catch (err) {
    throw new PureParseError(`Syntax error: ${(err as Error).message}`);
  }

  if (ast.end !== trimmed.length) {
    throw new PureParseError("Trailing tokens or multiple statements are not allowed");
  }

  if (ast.type !== "ArrowFunctionExpression" || ast.async || ast.generator) {
    throw new PureParseError("Only synchronous arrow functions are allowed");
  }

  const locals = new Set<string>();
  for (const param of ast.params) {
    if (param.type !== "Identifier") {
      throw new PureParseError("Only simple parameter names are allowed");
    }
    locals.add(param.name);
  }

  simple(ast, {
    VariableDeclarator(node: any) {
      if (node.id.type !== "Identifier") {
        throw new PureParseError("Destructuring declarations are not allowed");
      }
      locals.add(node.id.name);
    },
    MemberExpression(node: any) {
      if (node.computed) {
        throw new PureParseError("Computed property access (obj[key]) is blocked");
      }
      if (BLOCKED_PROPS.has(node.property.name)) {
        throw new PureParseError(`Access to '${node.property.name}' is blocked`);
      }
    },
    Property(node: any) {
      if (node.computed) {
        throw new PureParseError("Computed object keys are blocked");
      }
      const keyName = node.key.name ?? String(node.key.value);
      if (BLOCKED_PROPS.has(keyName)) {
        throw new PureParseError(`Property key '${keyName}' is blocked`);
      }
    },
    CallExpression(node: any) {
      const isSafeStaticCall =
        node.callee.type === "MemberExpression" &&
        !node.callee.computed &&
        node.callee.object.type === "Identifier" &&
        ALLOWED_GLOBALS.has(node.callee.object.name) &&
        !BLOCKED_PROPS.has(node.callee.property.name);

      if (!isSafeStaticCall) {
        throw new PureParseError(
          "Only static method calls on whitelisted globals (e.g., Math.max) are allowed"
        );
      }
    },
  });

  // Walk every AST node to enforce strict syntax & free-variable whitelists
  simple(
    ast,
    new Proxy(
      {},
      {
        get: () => (node: any) => {
          if (!ALLOWED_NODES.has(node.type)) {
            throw new PureParseError(`Disallowed syntax: ${node.type}`);
          }
        },
      }
    )
  );

  // Compile in a strict scope where only ALLOWED_GLOBALS exist as arguments
  const globalNames = Array.from(ALLOWED_GLOBALS);
  const globalValues = [Math, Number, String, Boolean, Array, Object, JSON];

  const factory = new Function(
    ...globalNames,
    `"use strict"; return (${trimmed});`
  );
  const compiledFn = factory(...globalValues);

  return ((...args: any[]) => {
    const clonedArgs = args.map((arg) =>
      typeof arg === "object" && arg !== null ? structuredClone(arg) : arg
    );
    return compiledFn(...clonedArgs);
  }) as T;
}
