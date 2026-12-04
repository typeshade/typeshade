// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { THIS_CAPTURE, authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { capturedName, captureArguments } from '../lower/local-functions/captures.js';
import { functionAround } from '../lower/closures.js';
import { writesOf, writtenAfter } from '../object-classes/captures.js';
import { optionalInner } from '../optional/registry.js';
import { isFunctionValue } from './registry.js';
import { slotLayoutOf } from './state.js';

export function isValueType(t: ShaderType): boolean {
  switch (t.kind) {
    case 'scalar':
    case 'f64':
    case 'vec':
    case 'vec64':
    case 'mat':
      return true;
    case 'struct': {
      const inner = optionalInner(t);
      return inner === undefined ? isFunctionValue(t) : isValueType(inner);
    }
    default:
      return false;
  }
}

export interface HeldCapture {
  readonly name: string;
  readonly reason: 'written' | 'object' | 'itself';
}

function outermostLoop(at: ts.Node): ts.Node {
  let loop: ts.Node = at;
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (ts.isFunctionLike(n)) break;
    if (ts.isIterationStatement(n, false)) loop = n;
  }
  return loop;
}

export function heldCaptureProblem(
  decl: FuncDecl,
  at: ts.Node,
  scope: LoweringScope,
): HeldCapture | undefined {
  for (const [i, key] of scope.capturesOf(decl.name).entries()) {
    if (key === THIS_CAPTURE) return { name: 'this', reason: 'object' };
    const name = capturedName(key);
    if (
      decl.params[i]?.mode === 'inout' ||
      writtenAfter(key, outermostLoop(at)) !== undefined ||
      writesOf(key).some((w) => functionAround(w) !== functionAround(key))
    ) {
      return { name, reason: 'written' };
    }
    const type = scope.bindingOfDeclaration(key)?.type ?? decl.params[i]?.type;
    if (type !== undefined && type.kind !== 'void' && !isValueType(type)) {
      return { name, reason: 'object' };
    }
  }
  return undefined;
}

export function refuseHeldCapture(
  problem: HeldCapture,
  shown: string,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      node,
      problem.reason === 'itself'
        ? `"${shown}" is a function value, and it holds "${problem.name}", a function value that ` +
            `can hold "${shown}" in turn: that is not supported yet (change 0162, deviation D5: ` +
            `the cell of a by-reference capture). Pass "${problem.name}" as an argument, or call ` +
            `"${shown}" where its value is needed.`
        : problem.reason === 'written'
          ? `"${shown}" is a function value, and it reads "${problem.name}", which it or the code ` +
            `around it writes after the value exists: a function value that holds a changing ` +
            `variable is not supported yet (change 0162, deviation D5: the cell of a ` +
            `by-reference capture). Pass "${problem.name}" as an argument, or call "${shown}" ` +
            `where its value is needed.`
          : `"${shown}" is a function value, and it reads "${problem.name}", an object that a ` +
            `function value would hold by reference: that is not supported yet (change 0162, ` +
            `deviation D5: the cell of a by-reference capture). Pass "${problem.name}" as an ` +
            `argument, or call "${shown}" where its value is needed.`,
      TS_CODES.UNSUPPORTED,
    ),
  );
}

export function heldCaptureValues(
  decl: FuncDecl,
  shown: string,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr[] | undefined {
  const problem = heldCaptureProblem(decl, node, scope);
  if (problem !== undefined) {
    refuseHeldCapture(problem, shown, node, sourceFile, diagnostics);
    return undefined;
  }
  const values = captureArguments(decl, shown, node, sourceFile, scope, diagnostics);
  if (values === undefined) return undefined;
  const odd = values.find((v) => !isValueType(v.type));
  if (odd !== undefined) {
    refuseHeldCapture(
      { name: authorTypeText(odd.type), reason: 'object' },
      shown,
      node,
      sourceFile,
      diagnostics,
    );
    return undefined;
  }
  return values;
}

export function holdsItself(
  captured: readonly Expr[],
  target: string,
  sourceFile: ts.SourceFile,
  seen: ReadonlySet<string> = new Set(),
): boolean {
  return captured.some((c) => {
    const t = c.type;
    if (t.kind !== 'struct' || !isFunctionValue(t) || seen.has(t.name)) return false;
    if (t.name === target) return true;
    const inner = slotLayoutOf(sourceFile, t.name).slots.map((type): Expr => ({
      op: 'lit',
      type,
      value: 0,
    }));
    return holdsItself(inner, target, sourceFile, new Set([...seen, t.name]));
  });
}
