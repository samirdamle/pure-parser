import type { Node } from "acorn";
import { PureParseError, type SourceLocation } from "../errors";
import {
  ALL_ALLOWED_INSTANCE_METHODS,
  CALLABLE_GLOBALS,
  isAllowedStaticMethod,
  isAllowedStaticProperty,
  STATIC_NAMESPACES,
} from "./builtins";
import { assertSafeKey, type PureFnLimits } from "./limits";

type AnyNode = Node & Record<string, unknown>;

const ALLOWED_BINARY_OPS = new Set([
  "+", "-", "*", "/", "%", "**",
  "==", "!=", "===", "!==",
  "<", "<=", ">", ">=",
  "<<", ">>", ">>>",
  "&", "|", "^",
]);

const ALLOWED_LOGICAL_OPS = new Set(["&&", "||", "??"]);
const ALLOWED_UNARY_OPS = new Set(["!", "-", "+", "typeof", "void"]);

export interface ValidateOptions {
  limits: PureFnLimits;
  allowRandom: boolean;
}

function getLoc(node: AnyNode): SourceLocation | undefined {
  const loc = node.loc as { start?: { line: number; column: number } } | undefined;
  return loc?.start ? { line: loc.start.line, column: loc.start.column } : undefined;
}

function asNode(value: unknown): AnyNode {
  return value as AnyNode;
}

function asNodeArray(value: unknown): AnyNode[] {
  return value as AnyNode[];
}

function checkDepth(depth: number, limits: PureFnLimits, loc?: SourceLocation): void {
  if (depth > limits.maxAstDepth) {
    throw new PureParseError(
      `AST depth exceeds limit (${limits.maxAstDepth})`,
      "RESOURCE_LIMIT",
      loc
    );
  }
}

function isBound(scopes: Set<string>[], name: string): boolean {
  for (let i = scopes.length - 1; i >= 0; i -= 1) {
    if (scopes[i]?.has(name)) {
      return true;
    }
  }
  return false;
}

function declareBinding(
  scopes: Set<string>[],
  name: string,
  loc?: SourceLocation
): void {
  if (STATIC_NAMESPACES.has(name)) {
    throw new PureParseError(
      `Cannot shadow built-in namespace '${name}'`,
      "DISALLOWED_IDENTIFIER",
      loc
    );
  }
  assertSafeKey(name, loc);
  const current = scopes[scopes.length - 1]!;
  if (current.has(name)) {
    throw new PureParseError(
      `Identifier '${name}' is already declared in this scope`,
      "SYNTAX_ERROR",
      loc
    );
  }
  current.add(name);
}

function validatePattern(
  pattern: AnyNode,
  scopes: Set<string>[],
  limits: PureFnLimits,
  depth: number
): void {
  const loc = getLoc(pattern);
  checkDepth(depth, limits, loc);

  switch (pattern.type) {
    case "Identifier":
      declareBinding(scopes, String(pattern.name), loc);
      return;
    case "ObjectPattern": {
      const properties = asNodeArray(pattern.properties);
      if (properties.length > limits.maxObjectKeys) {
        throw new PureParseError(
          `Destructured object exceeds key limit (${limits.maxObjectKeys})`,
          "RESOURCE_LIMIT",
          loc
        );
      }
      for (const prop of properties) {
        if (prop.type !== "Property") {
          throw new PureParseError(
            `Disallowed object pattern syntax: ${prop.type}`,
            "DISALLOWED_SYNTAX",
            getLoc(prop)
          );
        }
        if (prop.computed) {
          throw new PureParseError(
            "Computed destructuring keys are blocked",
            "DISALLOWED_PROPERTY",
            getLoc(prop)
          );
        }
        const keyNode = asNode(prop.key);
        const keyName = extractStaticKey(keyNode);
        assertSafeKey(keyName, getLoc(keyNode));
        validatePattern(asNode(prop.value), scopes, limits, depth + 1);
      }
      return;
    }
    case "ArrayPattern": {
      const elements = asNodeArray(pattern.elements);
      if (elements.length > limits.maxArrayLength) {
        throw new PureParseError(
          `Destructured array exceeds length limit (${limits.maxArrayLength})`,
          "RESOURCE_LIMIT",
          loc
        );
      }
      for (const element of elements) {
        if (element !== null) {
          validatePattern(element, scopes, limits, depth + 1);
        }
      }
      return;
    }
    default:
      throw new PureParseError(
        `Disallowed pattern syntax: ${pattern.type}`,
        "DISALLOWED_SYNTAX",
        loc
      );
  }
}

export function extractStaticKey(keyNode: AnyNode): string {
  if (keyNode.type === "Identifier") {
    return String(keyNode.name);
  }
  if (keyNode.type === "Literal") {
    if (typeof keyNode.value === "string" || typeof keyNode.value === "number") {
      return String(keyNode.value);
    }
  }
  throw new PureParseError(
    "Only string, number, or identifier property keys are allowed",
    "DISALLOWED_PROPERTY",
    getLoc(keyNode)
  );
}

function validateBlock(
  block: AnyNode,
  scopes: Set<string>[],
  options: ValidateOptions,
  depth: number
): void {
  const loc = getLoc(block);
  checkDepth(depth, options.limits, loc);

  scopes.push(new Set<string>());
  for (const stmt of asNodeArray(block.body)) {
    validateStatement(stmt, scopes, options, depth + 1);
  }
  scopes.pop();
}

function validateStatement(
  stmt: AnyNode,
  scopes: Set<string>[],
  options: ValidateOptions,
  depth: number
): void {
  const loc = getLoc(stmt);
  checkDepth(depth, options.limits, loc);

  switch (stmt.type) {
    case "VariableDeclaration": {
      if (stmt.kind !== "const") {
        throw new PureParseError(
          `Only 'const' declarations are allowed (got '${String(stmt.kind)}')`,
          "DISALLOWED_SYNTAX",
          loc
        );
      }
      for (const decl of asNodeArray(stmt.declarations)) {
        if (!decl.init) {
          throw new PureParseError(
            "Variable declarations must have an initializer",
            "SYNTAX_ERROR",
            getLoc(decl)
          );
        }
        validateExpression(asNode(decl.init), scopes, options, depth + 1);
        validatePattern(asNode(decl.id), scopes, options.limits, depth + 1);
      }
      return;
    }
    case "ReturnStatement": {
      if (stmt.argument) {
        validateExpression(asNode(stmt.argument), scopes, options, depth + 1);
      }
      return;
    }
    case "BlockStatement":
      validateBlock(stmt, scopes, options, depth + 1);
      return;
    default:
      throw new PureParseError(
        `Disallowed statement syntax: ${stmt.type}`,
        "DISALLOWED_SYNTAX",
        loc
      );
  }
}

export function validateArrowFunction(
  node: AnyNode,
  scopes: Set<string>[],
  options: ValidateOptions,
  depth: number
): void {
  const loc = getLoc(node);
  checkDepth(depth, options.limits, loc);

  if (node.type !== "ArrowFunctionExpression" || node.async || node.generator) {
    throw new PureParseError(
      "Only synchronous arrow functions are allowed",
      "DISALLOWED_SYNTAX",
      loc
    );
  }

  scopes.push(new Set<string>());
  for (const param of asNodeArray(node.params)) {
    validatePattern(param, scopes, options.limits, depth + 1);
  }

  const body = asNode(node.body);
  if (body.type === "BlockStatement") {
    validateBlock(body, scopes, options, depth + 1);
  } else {
    validateExpression(body, scopes, options, depth + 1);
  }
  scopes.pop();
}

function validateCall(
  node: AnyNode,
  scopes: Set<string>[],
  options: ValidateOptions,
  depth: number
): void {
  const loc = getLoc(node);
  const callee = asNode(node.callee);

  if (callee.type === "Identifier") {
    const name = String(callee.name);
    if (!CALLABLE_GLOBALS.has(name)) {
      throw new PureParseError(
        `Calling '${name}' directly is not allowed`,
        "DISALLOWED_CALL",
        loc
      );
    }
  } else if (callee.type === "MemberExpression") {
    if (callee.computed) {
      throw new PureParseError(
        "Computed method calls are blocked",
        "DISALLOWED_CALL",
        getLoc(callee)
      );
    }
    const prop = asNode(callee.property);
    if (prop.type !== "Identifier") {
      throw new PureParseError(
        "Invalid method call target",
        "DISALLOWED_CALL",
        getLoc(prop)
      );
    }
    const methodName = String(prop.name);
    assertSafeKey(methodName, getLoc(prop));

    const obj = asNode(callee.object);
    if (obj.type === "Identifier" && STATIC_NAMESPACES.has(String(obj.name))) {
      const ns = String(obj.name);
      if (!isAllowedStaticMethod(ns, methodName, options.allowRandom)) {
        throw new PureParseError(
          `Call to '${ns}.${methodName}' is blocked`,
          "DISALLOWED_CALL",
          loc
        );
      }
    } else {
      if (!ALL_ALLOWED_INSTANCE_METHODS.has(methodName)) {
        throw new PureParseError(
          `Method '.${methodName}()' is not allowed`,
          "DISALLOWED_CALL",
          loc
        );
      }
      validateExpression(obj, scopes, options, depth + 1);
    }
  } else {
    throw new PureParseError(
      "Only allowlisted static and instance method calls are allowed",
      "DISALLOWED_CALL",
      loc
    );
  }

  for (const arg of asNodeArray(node.arguments)) {
    if (arg.type === "SpreadElement") {
      validateExpression(asNode(arg.argument), scopes, options, depth + 1);
    } else {
      validateExpression(arg, scopes, options, depth + 1);
    }
  }
}

function validateExpression(
  node: AnyNode,
  scopes: Set<string>[],
  options: ValidateOptions,
  depth: number
): void {
  const loc = getLoc(node);
  checkDepth(depth, options.limits, loc);

  switch (node.type) {
    case "Literal": {
      if ("regex" in node && node.regex) {
        throw new PureParseError(
          "Regular expression literals are blocked to prevent ReDoS",
          "DISALLOWED_SYNTAX",
          loc
        );
      }
      if ("bigint" in node && node.bigint) {
        throw new PureParseError(
          "BigInt literals are not supported",
          "DISALLOWED_SYNTAX",
          loc
        );
      }
      return;
    }
    case "Identifier": {
      const name = String(node.name);
      if (name === "undefined") {
        return;
      }
      if (STATIC_NAMESPACES.has(name)) {
        throw new PureParseError(
          `Namespace '${name}' can only be used in static calls or constant access`,
          "DISALLOWED_GLOBAL",
          loc
        );
      }
      assertSafeKey(name, loc);
      if (!isBound(scopes, name)) {
        throw new PureParseError(
          `Reference to unbound identifier '${name}' is blocked`,
          "DISALLOWED_IDENTIFIER",
          loc
        );
      }
      return;
    }
    case "ArrowFunctionExpression":
      validateArrowFunction(node, scopes, options, depth + 1);
      return;
    case "BinaryExpression": {
      const op = String(node.operator);
      if (!ALLOWED_BINARY_OPS.has(op)) {
        throw new PureParseError(
          `Operator '${op}' is not allowed`,
          "DISALLOWED_SYNTAX",
          loc
        );
      }
      validateExpression(asNode(node.left), scopes, options, depth + 1);
      validateExpression(asNode(node.right), scopes, options, depth + 1);
      return;
    }
    case "LogicalExpression": {
      const op = String(node.operator);
      if (!ALLOWED_LOGICAL_OPS.has(op)) {
        throw new PureParseError(
          `Logical operator '${op}' is not allowed`,
          "DISALLOWED_SYNTAX",
          loc
        );
      }
      validateExpression(asNode(node.left), scopes, options, depth + 1);
      validateExpression(asNode(node.right), scopes, options, depth + 1);
      return;
    }
    case "UnaryExpression": {
      const op = String(node.operator);
      if (!ALLOWED_UNARY_OPS.has(op)) {
        throw new PureParseError(
          `Unary operator '${op}' is not allowed`,
          "DISALLOWED_SYNTAX",
          loc
        );
      }
      validateExpression(asNode(node.argument), scopes, options, depth + 1);
      return;
    }
    case "ConditionalExpression":
      validateExpression(asNode(node.test), scopes, options, depth + 1);
      validateExpression(asNode(node.consequent), scopes, options, depth + 1);
      validateExpression(asNode(node.alternate), scopes, options, depth + 1);
      return;
    case "ChainExpression":
      validateExpression(asNode(node.expression), scopes, options, depth + 1);
      return;
    case "MemberExpression": {
      const obj = asNode(node.object);
      const prop = asNode(node.property);

      if (obj.type === "Identifier" && STATIC_NAMESPACES.has(String(obj.name))) {
        const ns = String(obj.name);
        if (node.computed || prop.type !== "Identifier") {
          throw new PureParseError(
            `Computed access on namespace '${ns}' is blocked`,
            "DISALLOWED_PROPERTY",
            loc
          );
        }
        const propName = String(prop.name);
        if (!isAllowedStaticProperty(ns, propName)) {
          throw new PureParseError(
            `Access to '${ns}.${propName}' is blocked`,
            "DISALLOWED_PROPERTY",
            loc
          );
        }
        return;
      }

      validateExpression(obj, scopes, options, depth + 1);
      if (node.computed) {
        if (prop.type === "Literal" && (typeof prop.value === "string" || typeof prop.value === "number")) {
          assertSafeKey(String(prop.value), getLoc(prop));
        }
        validateExpression(prop, scopes, options, depth + 1);
      } else {
        if (prop.type !== "Identifier") {
          throw new PureParseError(
            "Invalid member property access",
            "DISALLOWED_PROPERTY",
            getLoc(prop)
          );
        }
        assertSafeKey(String(prop.name), getLoc(prop));
      }
      return;
    }
    case "ArrayExpression": {
      const elements = asNodeArray(node.elements);
      if (elements.length > options.limits.maxArrayLength) {
        throw new PureParseError(
          `Array literal exceeds length limit (${options.limits.maxArrayLength})`,
          "RESOURCE_LIMIT",
          loc
        );
      }
      for (const el of elements) {
        if (el === null) {
          throw new PureParseError(
            "Sparse array literals are not allowed",
            "DISALLOWED_SYNTAX",
            loc
          );
        }
        if (el.type === "SpreadElement") {
          validateExpression(asNode(el.argument), scopes, options, depth + 1);
        } else {
          validateExpression(el, scopes, options, depth + 1);
        }
      }
      return;
    }
    case "ObjectExpression": {
      const properties = asNodeArray(node.properties);
      if (properties.length > options.limits.maxObjectKeys) {
        throw new PureParseError(
          `Object literal exceeds key limit (${options.limits.maxObjectKeys})`,
          "RESOURCE_LIMIT",
          loc
        );
      }
      for (const prop of properties) {
        if (prop.type === "SpreadElement") {
          validateExpression(asNode(prop.argument), scopes, options, depth + 1);
          continue;
        }
        if (prop.type !== "Property" || prop.kind !== "init" || prop.method) {
          throw new PureParseError(
            "Getters, setters, and object methods are blocked",
            "DISALLOWED_SYNTAX",
            getLoc(prop)
          );
        }
        if (prop.computed) {
          throw new PureParseError(
            "Computed object keys are blocked",
            "DISALLOWED_PROPERTY",
            getLoc(prop)
          );
        }
        const keyNode = asNode(prop.key);
        const keyName = extractStaticKey(keyNode);
        assertSafeKey(keyName, getLoc(keyNode));
        validateExpression(asNode(prop.value), scopes, options, depth + 1);
      }
      return;
    }
    case "TemplateLiteral": {
      for (const expr of asNodeArray(node.expressions)) {
        validateExpression(expr, scopes, options, depth + 1);
      }
      return;
    }
    case "CallExpression":
      validateCall(node, scopes, options, depth);
      return;
    default:
      throw new PureParseError(
        `Disallowed syntax: ${node.type}`,
        "DISALLOWED_SYNTAX",
        loc
      );
  }
}
