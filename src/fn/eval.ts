import type { Node } from "acorn";
import { PureParseError } from "../errors";
import {
  callGlobalFunction,
  callInstanceMethod,
  callStaticMethod,
  isPureClosure,
  readStaticProperty,
  STATIC_NAMESPACES,
  toSafeString,
  type PureClosure,
  type Scope,
} from "./builtins";
import {
  assertSafeKey,
  defineSafeProp,
  isPlainObject,
  type ExecutionBudget,
} from "./limits";
import { extractStaticKey } from "./validate";

type AnyNode = Node & Record<string, unknown>;

const SHORT_CIRCUIT = Symbol("SHORT_CIRCUIT");

interface ReturnSignal {
  readonly __return: true;
  readonly value: unknown;
}

function isReturnSignal(value: unknown): value is ReturnSignal {
  return (
    typeof value === "object" &&
    value !== null &&
    "__return" in value &&
    (value as { __return?: unknown }).__return === true
  );
}

function asNode(value: unknown): AnyNode {
  return value as AnyNode;
}

function asNodeArray(value: unknown): AnyNode[] {
  return value as AnyNode[];
}

function lookupIdentifier(scope: Scope, name: string): unknown {
  let cursor: Scope | null = scope;
  while (cursor !== null) {
    if (cursor.bindings.has(name)) {
      return cursor.bindings.get(name);
    }
    cursor = cursor.parent;
  }
  throw new PureParseError(
    `Reference to unbound identifier '${name}' is blocked`,
    "DISALLOWED_IDENTIFIER"
  );
}

function bindPattern(
  pattern: AnyNode,
  value: unknown,
  bindings: Map<string, unknown>,
  budget: ExecutionBudget
): void {
  budget.consumeStep();
  switch (pattern.type) {
    case "Identifier":
      bindings.set(String(pattern.name), value);
      return;
    case "ObjectPattern": {
      if (!isPlainObject(value) && !Array.isArray(value)) {
        throw new PureParseError(
          "Cannot destructure non-object value",
          "INVALID_INPUT"
        );
      }
      for (const prop of asNodeArray(pattern.properties)) {
        const key = extractStaticKey(asNode(prop.key));
        assertSafeKey(key);
        const propVal = Object.prototype.hasOwnProperty.call(value, key)
          ? (value as Record<string, unknown>)[key]
          : undefined;
        bindPattern(asNode(prop.value), propVal, bindings, budget);
      }
      return;
    }
    case "ArrayPattern": {
      if (!Array.isArray(value)) {
        throw new PureParseError(
          "Cannot destructure non-array value",
          "INVALID_INPUT"
        );
      }
      const elements = asNodeArray(pattern.elements);
      for (let i = 0; i < elements.length; i += 1) {
        const el = elements[i];
        if (el !== null && el !== undefined) {
          bindPattern(el, value[i], bindings, budget);
        }
      }
      return;
    }
    default:
      throw new PureParseError(
        `Unsupported pattern syntax: ${pattern.type}`,
        "DISALLOWED_SYNTAX"
      );
  }
}

export interface EvalContext {
  budget: ExecutionBudget;
  allowRandom: boolean;
}

export function createClosure(
  arrowNode: AnyNode,
  env: Scope
): PureClosure {
  return {
    __kind: "PureClosure",
    params: asNodeArray(arrowNode.params),
    body: arrowNode.body,
    env,
  };
}

export function invokeClosure(
  closure: PureClosure,
  args: unknown[],
  ctx: EvalContext
): unknown {
  ctx.budget.enterCall();
  try {
    const scope: Scope = { parent: closure.env, bindings: new Map() };
    for (let i = 0; i < closure.params.length; i += 1) {
      bindPattern(asNode(closure.params[i]), args[i], scope.bindings, ctx.budget);
    }

    const body = asNode(closure.body);
    if (body.type === "BlockStatement") {
      const outcome = evalBlock(body, scope, ctx);
      return isReturnSignal(outcome) ? outcome.value : undefined;
    }
    return evalExpression(body, scope, ctx);
  } finally {
    ctx.budget.exitCall();
  }
}

function evalBlock(
  block: AnyNode,
  parentScope: Scope,
  ctx: EvalContext
): ReturnSignal | undefined {
  const scope: Scope = { parent: parentScope, bindings: new Map() };
  for (const stmt of asNodeArray(block.body)) {
    ctx.budget.consumeStep();
    switch (stmt.type) {
      case "VariableDeclaration": {
        for (const decl of asNodeArray(stmt.declarations)) {
          const val = evalExpression(asNode(decl.init), scope, ctx);
          bindPattern(asNode(decl.id), val, scope.bindings, ctx.budget);
        }
        break;
      }
      case "ReturnStatement": {
        const value = stmt.argument
          ? evalExpression(asNode(stmt.argument), scope, ctx)
          : undefined;
        return { __return: true, value };
      }
      case "BlockStatement": {
        const outcome = evalBlock(stmt, scope, ctx);
        if (isReturnSignal(outcome)) {
          return outcome;
        }
        break;
      }
      default:
        throw new PureParseError(
          `Disallowed statement syntax: ${stmt.type}`,
          "DISALLOWED_SYNTAX"
        );
    }
  }
  return undefined;
}

function readMemberProperty(
  target: unknown,
  rawKey: unknown,
  optional: boolean
): unknown {
  if (target === null || target === undefined) {
    if (optional) {
      return SHORT_CIRCUIT;
    }
    throw new PureParseError(
      `Cannot read property of ${String(target)}`,
      "INVALID_INPUT"
    );
  }

  if (typeof rawKey !== "string" && typeof rawKey !== "number") {
    throw new PureParseError(
      "Property key must be a string or number",
      "DISALLOWED_PROPERTY"
    );
  }

  const key = String(rawKey);
  assertSafeKey(key);

  if (typeof target === "string") {
    if (key === "length") {
      return target.length;
    }
    const idx = Number(key);
    if (Number.isInteger(idx) && idx >= 0 && idx < target.length && String(idx) === key) {
      return target[idx];
    }
    return undefined;
  }

  if (Array.isArray(target)) {
    if (key === "length") {
      return target.length;
    }
    return Object.prototype.hasOwnProperty.call(target, key)
      ? (target as unknown as Record<string, unknown>)[key]
      : undefined;
  }

  if (isPlainObject(target)) {
    return Object.prototype.hasOwnProperty.call(target, key)
      ? target[key]
      : undefined;
  }

  return undefined;
}

function evalChainable(
  node: AnyNode,
  scope: Scope,
  ctx: EvalContext,
  inChain: boolean
): unknown {
  ctx.budget.consumeStep();

  if (node.type === "MemberExpression") {
    const obj = asNode(node.object);
    if (obj.type === "Identifier" && STATIC_NAMESPACES.has(String(obj.name))) {
      return readStaticProperty(String(obj.name), String(asNode(node.property).name));
    }

    const target = inChain
      ? evalChainable(obj, scope, ctx, true)
      : evalExpression(obj, scope, ctx);
    if (target === SHORT_CIRCUIT) {
      return SHORT_CIRCUIT;
    }

    if (node.optional && (target === null || target === undefined)) {
      return SHORT_CIRCUIT;
    }

    const key = node.computed
      ? evalExpression(asNode(node.property), scope, ctx)
      : String(asNode(node.property).name);

    return readMemberProperty(target, key, Boolean(node.optional));
  }

  if (node.type === "CallExpression") {
    const callee = asNode(node.callee);
    const args: unknown[] = [];
    for (const arg of asNodeArray(node.arguments)) {
      if (arg.type === "SpreadElement") {
        const spreadVal = evalExpression(asNode(arg.argument), scope, ctx);
        if (!Array.isArray(spreadVal)) {
          throw new PureParseError("Spread argument must be an array", "INVALID_INPUT");
        }
        ctx.budget.assertArrayLength(args.length + spreadVal.length);
        args.push(...spreadVal);
      } else {
        ctx.budget.assertArrayLength(args.length + 1);
        args.push(evalExpression(arg, scope, ctx));
      }
    }

    const invoker = (closure: PureClosure, cbArgs: unknown[]): unknown =>
      invokeClosure(closure, cbArgs, ctx);

    if (callee.type === "Identifier") {
      return callGlobalFunction(String(callee.name), args, ctx.budget);
    }

    if (callee.type === "MemberExpression") {
      const obj = asNode(callee.object);
      const methodName = String(asNode(callee.property).name);

      if (obj.type === "Identifier" && STATIC_NAMESPACES.has(String(obj.name))) {
        return callStaticMethod(
          String(obj.name),
          methodName,
          args,
          ctx.budget,
          invoker,
          ctx.allowRandom
        );
      }

      const target = inChain
        ? evalChainable(obj, scope, ctx, true)
        : evalExpression(obj, scope, ctx);
      if (target === SHORT_CIRCUIT) {
        return SHORT_CIRCUIT;
      }
      if (callee.optional && (target === null || target === undefined)) {
        return SHORT_CIRCUIT;
      }
      return callInstanceMethod(target, methodName, args, ctx.budget, invoker);
    }

    throw new PureParseError("Disallowed call target", "DISALLOWED_CALL");
  }

  return evalExpression(node, scope, ctx);
}

function evalBinary(
  operator: string,
  left: unknown,
  right: unknown,
  budget: ExecutionBudget
): unknown {
  if (isPureClosure(left) || isPureClosure(right)) {
    throw new PureParseError(
      "Closures cannot be used as binary operands",
      "DISALLOWED_SYNTAX"
    );
  }
  switch (operator) {
    case "+": {
      if (typeof left === "string" || typeof right === "string") {
        const ls = toSafeString(left, budget);
        const rs = toSafeString(right, budget);
        budget.assertStringLength(ls.length + rs.length);
        return ls + rs;
      }
      return (left as number) + (right as number);
    }
    case "-":
      return (left as number) - (right as number);
    case "*":
      return (left as number) * (right as number);
    case "/":
      return (left as number) / (right as number);
    case "%":
      return (left as number) % (right as number);
    case "**":
      return (left as number) ** (right as number);
    case "==":
      return left == right;
    case "!=":
      return left != right;
    case "===":
      return left === right;
    case "!==":
      return left !== right;
    case "<":
      return (left as number) < (right as number);
    case "<=":
      return (left as number) <= (right as number);
    case ">":
      return (left as number) > (right as number);
    case ">=":
      return (left as number) >= (right as number);
    case "<<":
      return (left as number) << (right as number);
    case ">>":
      return (left as number) >> (right as number);
    case ">>>":
      return (left as number) >>> (right as number);
    case "&":
      return (left as number) & (right as number);
    case "|":
      return (left as number) | (right as number);
    case "^":
      return (left as number) ^ (right as number);
    default:
      throw new PureParseError(`Disallowed operator '${operator}'`, "DISALLOWED_SYNTAX");
  }
}

export function evalExpression(
  node: AnyNode,
  scope: Scope,
  ctx: EvalContext
): unknown {
  ctx.budget.consumeStep();

  switch (node.type) {
    case "Literal":
      return node.value;
    case "Identifier": {
      const name = String(node.name);
      if (name === "undefined") {
        return undefined;
      }
      return lookupIdentifier(scope, name);
    }
    case "ArrowFunctionExpression":
      return createClosure(node, scope);
    case "BinaryExpression": {
      const left = evalExpression(asNode(node.left), scope, ctx);
      const right = evalExpression(asNode(node.right), scope, ctx);
      return evalBinary(String(node.operator), left, right, ctx.budget);
    }
    case "LogicalExpression": {
      const left = evalExpression(asNode(node.left), scope, ctx);
      const op = String(node.operator);
      if (op === "&&") {
        return left ? evalExpression(asNode(node.right), scope, ctx) : left;
      }
      if (op === "||") {
        return left ? left : evalExpression(asNode(node.right), scope, ctx);
      }
      if (op === "??") {
        return left !== null && left !== undefined
          ? left
          : evalExpression(asNode(node.right), scope, ctx);
      }
      throw new PureParseError(`Disallowed logical operator '${op}'`, "DISALLOWED_SYNTAX");
    }
    case "UnaryExpression": {
      const arg = evalExpression(asNode(node.argument), scope, ctx);
      switch (String(node.operator)) {
        case "!":
          return !arg;
        case "-":
          return -(arg as number);
        case "+":
          return +(arg as number);
        case "typeof":
          return isPureClosure(arg) ? "function" : typeof arg;
        case "void":
          return undefined;
        default:
          throw new PureParseError(
            `Disallowed unary operator '${String(node.operator)}'`,
            "DISALLOWED_SYNTAX"
          );
      }
    }
    case "ConditionalExpression": {
      const test = evalExpression(asNode(node.test), scope, ctx);
      return test
        ? evalExpression(asNode(node.consequent), scope, ctx)
        : evalExpression(asNode(node.alternate), scope, ctx);
    }
    case "ChainExpression": {
      const value = evalChainable(asNode(node.expression), scope, ctx, true);
      return value === SHORT_CIRCUIT ? undefined : value;
    }
    case "MemberExpression":
    case "CallExpression": {
      const value = evalChainable(node, scope, ctx, false);
      return value === SHORT_CIRCUIT ? undefined : value;
    }
    case "ArrayExpression": {
      const out: unknown[] = [];
      for (const el of asNodeArray(node.elements)) {
        if (el.type === "SpreadElement") {
          const spreadVal = evalExpression(asNode(el.argument), scope, ctx);
          if (!Array.isArray(spreadVal)) {
            throw new PureParseError("Array spread expects an array", "INVALID_INPUT");
          }
          ctx.budget.assertArrayLength(out.length + spreadVal.length);
          out.push(...spreadVal);
        } else {
          ctx.budget.assertArrayLength(out.length + 1);
          out.push(evalExpression(el, scope, ctx));
        }
      }
      return out;
    }
    case "ObjectExpression": {
      const out: Record<string, unknown> = {};
      let keyCount = 0;
      for (const prop of asNodeArray(node.properties)) {
        if (prop.type === "SpreadElement") {
          const spreadVal = evalExpression(asNode(prop.argument), scope, ctx);
          if (spreadVal === null || spreadVal === undefined) {
            continue;
          }
          if (!isPlainObject(spreadVal) && !Array.isArray(spreadVal)) {
            throw new PureParseError(
              "Object spread expects a plain object or array",
              "INVALID_INPUT"
            );
          }
          for (const key of Object.keys(spreadVal)) {
            ctx.budget.consumeStep();
            assertSafeKey(key);
            if (!Object.prototype.hasOwnProperty.call(out, key)) {
              keyCount += 1;
              ctx.budget.assertObjectKeys(keyCount);
            }
            defineSafeProp(out, key, (spreadVal as Record<string, unknown>)[key]);
          }
          continue;
        }
        const key = extractStaticKey(asNode(prop.key));
        assertSafeKey(key);
        const value = evalExpression(asNode(prop.value), scope, ctx);
        if (!Object.prototype.hasOwnProperty.call(out, key)) {
          keyCount += 1;
          ctx.budget.assertObjectKeys(keyCount);
        }
        defineSafeProp(out, key, value);
      }
      return out;
    }
    case "TemplateLiteral": {
      const quasis = asNodeArray(node.quasis);
      const exprs = asNodeArray(node.expressions);
      let result = "";
      for (let i = 0; i < quasis.length; i += 1) {
        const value = quasis[i]!.value as { cooked?: string | null; raw: string };
        result += value.cooked ?? value.raw;
        ctx.budget.assertStringLength(result.length);
        if (i < exprs.length) {
          result += toSafeString(evalExpression(exprs[i]!, scope, ctx), ctx.budget);
          ctx.budget.assertStringLength(result.length);
        }
      }
      return result;
    }
    default:
      throw new PureParseError(
        `Disallowed syntax: ${node.type}`,
        "DISALLOWED_SYNTAX"
      );
  }
}
