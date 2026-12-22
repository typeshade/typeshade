import ts from 'typescript';
import { calleeAt } from '../callee-at.js';
import { exportedFunction } from '../exported.js';
import { identifiersNamed } from '../syntax-lookup.js';
import { skipParenNodes } from '../written-syntax.js';
import { enclosingFunction, type Decision } from './arrival.js';
import { givenTo, type Call } from './calls.js';
import type { KnownValues } from './known-value.js';
import { compared, I32_MINIMUM, isScalar, truth, type Value } from './value.js';

type Source = 'run time' | 'fixed' | 'bound';

const PASSED_BY_VALUE = /^(?:i32|u32|f32|f16|bool|boolean|number|vec[234](?:[iufh]|<\w+>)?)$/;
const COMPONENTS = /^(?:[xyzw]{1,4}|[rgba]{1,4})$/;

const ofKnown = (v: Value): Source =>
  isScalar(v) && !v.converted && v.bits !== I32_MINIMUM ? 'fixed' : 'bound';

const together = (sources: readonly Source[]): Source =>
  sources.includes('bound') ? 'bound' : sources.includes('run time') ? 'run time' : 'fixed';

const takesAnyInput = (fn: ts.SignatureDeclaration): boolean =>
  enclosingFunction(fn) === undefined &&
  ts.isFunctionDeclaration(fn) &&
  fn.name !== undefined &&
  (identifiersNamed(fn.getSourceFile(), fn.name.text).length === 1 ||
    exportedFunction(fn, fn.getSourceFile()));

const MIXES: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);

const unmixed = (sources: readonly Source[]): Source =>
  sources.every((s) => s === 'run time') ? 'run time' : 'bound';

const isLogical = (k: ts.SyntaxKind): boolean =>
  k === ts.SyntaxKind.AmpersandAmpersandToken || k === ts.SyntaxKind.BarBarToken;

class Sources {
  readonly inputs = new Set<ts.Node>();
  private readonly variables = new Map<ts.Node, Source>();

  constructor(private readonly values: KnownValues) {}

  of(e: ts.Expression, call: Call | undefined): Source {
    const n = skipParenNodes(e);
    if (ts.isNumericLiteral(n)) return 'fixed';
    const known = this.values.at(n, call);
    if (known !== undefined) return ofKnown(known);
    if (ts.isIdentifier(n)) return this.named(n, call);
    if (ts.isPrefixUnaryExpression(n)) {
      return n.operator === ts.SyntaxKind.PlusPlusToken ||
        n.operator === ts.SyntaxKind.MinusMinusToken
        ? 'bound'
        : this.of(n.operand, call);
    }
    if (ts.isPropertyAccessExpression(n) && COMPONENTS.test(n.name.text)) {
      return this.of(n.expression, call);
    }
    if (ts.isBinaryExpression(n)) return this.binary(n, call);
    if (ts.isCallExpression(n)) return this.called(n, call);
    return 'bound';
  }

  private binary(n: ts.BinaryExpression, call: Call | undefined): Source {
    const k = n.operatorToken.kind;
    if (k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment) return 'bound';
    const sides = [n.left, n.right].map((side) =>
      isLogical(k) && truth(this.values.at(side, call)) === undefined
        ? this.condition(side, call)
        : this.of(side, call),
    );
    return MIXES.has(k) ? together(sides) : unmixed(sides);
  }

  condition(e: ts.Expression, call: Call | undefined): Source {
    return this.of(e, call) === 'run time' ? 'run time' : 'bound';
  }

  private called(n: ts.CallExpression, call: Call | undefined): Source {
    if (!ts.isIdentifier(n.expression)) return 'bound';
    const name = n.expression.text;
    if (calleeAt(name, n, Infinity) !== undefined || this.values.declared(n.expression)) {
      return 'bound';
    }
    return unmixed(n.arguments.map((a) => this.of(a, call)));
  }

  private named(id: ts.Identifier, call: Call | undefined): Source {
    const d = this.values.heldBy(id);
    if (d === undefined || this.values.usesOf(d).stores.length > 0) return 'bound';
    if (ts.isParameter(d)) return this.parameter(d, call);
    const known = this.variables.get(d);
    if (known !== undefined) return known;
    const source = d.initializer === undefined ? 'bound' : this.of(d.initializer, call);
    this.variables.set(d, source);
    return source;
  }

  private parameter(d: ts.ParameterDeclaration, call: Call | undefined): Source {
    const type = d.type?.getText().replace(/\s/g, '') ?? 'number';
    if (!PASSED_BY_VALUE.test(type)) return 'bound';
    const given = givenTo(d, call);
    if (given === undefined) {
      this.inputs.add(d);
      return takesAnyInput(d.parent) ? 'run time' : 'bound';
    }
    return given.e === undefined ? 'bound' : this.of(given.e, given.call);
  }
}

function firstTurn(
  condition: ts.Expression,
  values: KnownValues,
  call: Call | undefined,
): Decision | undefined {
  const n = skipParenNodes(condition);
  const loop = condition.parent;
  if (!ts.isForStatement(loop) || loop.condition !== condition || !ts.isBinaryExpression(n)) {
    return undefined;
  }
  const d = ts.isIdentifier(n.left) ? values.heldBy(n.left) : undefined;
  if (d?.initializer === undefined || d.parent !== loop.initializer) return undefined;
  const [start, end] = [values.at(d.initializer, call), values.at(n.right, call)];
  if (compared(n.operatorToken.kind, start, end) === true) return new Set();
  const limit = new Sources(values);
  const runs = ofKnown(start) === 'fixed' && limit.of(n.right, call) === 'run time';
  return runs ? limit.inputs : 'bound';
}

export const decisionOf =
  (values: KnownValues, call: Call | undefined) =>
  (condition: ts.Expression): Decision => {
    const known = truth(values.at(condition, call)) ?? firstTurn(condition, values, call);
    if (known !== undefined) return known;
    const sources = new Sources(values);
    return sources.condition(condition, call) === 'run time' ? sources.inputs : 'bound';
  };
