// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../core/ir/types.js';
import {
  THIS_CAPTURE,
  authorTypeText,
  irNameOf,
  type Binding,
  type LoweringScope,
} from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { capturedName, captureArguments } from '../lower/local-functions/captures.js';
import { functionAround, isOuterThis } from '../lower/closures.js';
import { writesOf, writtenAfter } from '../object-classes/captures.js';
import { optionalInner } from '../optional/registry.js';
import { isFunctionValue } from './registry.js';
import { slotLayoutOf, type CaptureSlot } from './state.js';
import { markValueRefusals } from './value-refusals.js';
import { cellIndexName, isCelled, newCell, noteCelled, wantCell } from './cells/registry.js';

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
  readonly reason: 'written' | 'object';
}

function outermostLoop(at: ts.Node): ts.Node {
  let loop: ts.Node = at;
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (ts.isFunctionLike(n)) break;
    if (ts.isIterationStatement(n, false)) loop = n;
  }
  return loop;
}

function captureProblem(
  decl: FuncDecl,
  i: number,
  key: ts.Node | typeof THIS_CAPTURE,
  at: ts.Node,
  scope: LoweringScope,
): HeldCapture | undefined {
  if (key === THIS_CAPTURE || isOuterThis(key)) return { name: 'this', reason: 'object' };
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
  return undefined;
}

const cellableKinds: ReadonlySet<ShaderType['kind']> = new Set([
  'scalar',
  'f64',
  'vec',
  'vec64',
  'mat',
  'struct',
]);

export function cellOwnBinding(key: ts.Node | typeof THIS_CAPTURE, scope: LoweringScope) {
  if (key === THIS_CAPTURE || isOuterThis(key)) return undefined;
  const b = scope.bindingOfDeclaration(key);
  if (b === undefined || b.capture !== undefined || scope.owner() === undefined) return undefined;
  if (b.reference === true && !ts.isParameter(key)) return undefined;
  if ((b.kind !== 'local' && b.kind !== 'param') || !cellableKinds.has(b.type.kind)) {
    return undefined;
  }
  if (b.kind === 'param' && b.type.kind === 'struct' && !isValueType(b.type)) return undefined;
  return b;
}

export interface HeldCaptures {
  readonly values: Expr[];
  readonly slots: CaptureSlot[];
}

export function heldCaptureValues(
  decl: FuncDecl,
  shown: string,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  structName: string,
): HeldCaptures | undefined {
  const keys = scope.capturesOf(decl.name);
  const celled = new Map<number, Binding>();
  let pending = false;
  for (const [i, key] of keys.entries()) {
    const problem = captureProblem(decl, i, key, node, scope);
    if (problem === undefined) continue;
    const own = cellOwnBinding(key, scope);
    if (own === undefined) {
      refuseHeldCapture(problem, shown, node, sourceFile, diagnostics);
      return undefined;
    }
    celled.set(i, own);
    if (!isCelled(sourceFile, key as ts.Node)) {
      wantCell(sourceFile, key as ts.Node);
      pending = true;
    }
  }
  if (pending) return undefined;
  const values = captureArguments(decl, shown, node, sourceFile, scope, diagnostics);
  if (values === undefined) return undefined;
  const slots: CaptureSlot[] = [];
  for (const [i, value] of values.entries()) {
    const own = celled.get(i);
    if (own !== undefined) {
      const irName = irNameOf(own);
      noteCelled(scope.owner()!.name, { irName, type: own.type, site: keys[i] as ts.Node });
      values[i] = { op: 'varref', type: u32T, name: cellIndexName(irName) };
      slots.push({ type: u32T, cell: own.type });
    } else if (!isValueType(value.type)) {
      refuseHeldCapture(
        { name: authorTypeText(value.type), reason: 'object' },
        shown,
        node,
        sourceFile,
        diagnostics,
      );
      return undefined;
    } else if (holdsItself([value], structName, sourceFile)) {
      values[i] = newCell(value.type, value, node);
      slots.push({ type: u32T, cell: value.type });
    } else {
      slots.push({ type: value.type });
    }
  }
  return { values, slots };
}

export function refuseHeldCapture(
  problem: HeldCapture,
  shown: string,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const refusal = makeDiagnostic(
    sourceFile,
    node,
    problem.reason === 'written'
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
  );
  markValueRefusals([refusal]);
  diagnostics.push(refusal);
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
