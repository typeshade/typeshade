// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Node, SourceFile } from 'typescript/ast';
import { isFunctionLike, isIterationStatement, isParameterDeclaration } from 'typescript/ast/is';
import type { Expr, FuncDecl, StructDecl } from '../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../core/ir/types.js';
import {
  THIS_CAPTURE,
  authorTypeText,
  irNameOf,
  type Binding,
  type CaptureKey,
  type LoweringScope,
} from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { capturedName, captureArguments } from '../lower/local-functions/captures.js';
import { functionAround } from '../lower/closures.js';
import { isOuterThis } from '../lower/this-owner.js';
import { writesOf, writtenAfter } from '../object-classes/captures.js';
import { optionalInner } from '../optional/registry.js';
import { isFunctionValue } from './registry.js';
import { slotLayoutOf, type CaptureSlot } from './state.js';
import { markValueRefusals } from './value-refusals.js';
import { cellIndexName } from './cells/index-names.js';
import { isCelled, newCell, noteCelled, wantCell } from './cells/registry.js';
import { isIndexed, noteHolder } from './cells/requests.js';
import {
  counterLoopOf,
  holdShared,
  isFixedSize,
  isHanded,
  sharedBinding,
  writtenInBody,
  writtenInLoop,
} from './shared-capture.js';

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

function outermostLoop(at: Node): Node {
  let loop: Node = at;
  for (let n: Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (isFunctionLike(n)) break;
    if (isIterationStatement(n, false)) loop = n;
  }
  return loop;
}

function captureProblem(
  decl: FuncDecl,
  i: number,
  key: CaptureKey,
  at: Node,
  scope: LoweringScope,
): HeldCapture | undefined {
  if (key === THIS_CAPTURE || isOuterThis(key)) return { name: 'this', reason: 'object' };
  const name = capturedName(key);
  const counted = counterLoopOf(key);
  if (counted !== undefined) {
    return writtenInBody(key, counted) ? { name, reason: 'written' } : undefined;
  }
  if (
    decl.params[i]?.mode === 'inout' ||
    writtenAfter(key, outermostLoop(at)) !== undefined ||
    writesOf(key).some((w) => functionAround(w) !== functionAround(key)) ||
    ((scope.bindingOfDeclaration(key)?.capture !== undefined || isHanded(key, scope)) &&
      writtenInLoop(key))
  ) {
    return { name, reason: 'written' };
  }
  const type = scope.bindingOfDeclaration(key)?.type ?? decl.params[i]?.type;
  if (type !== undefined && type.kind !== 'void' && !isValueType(type)) {
    return { name, reason: 'object' };
  }
  return undefined;
}

export const cellableKinds: ReadonlySet<ShaderType['kind']> = new Set([
  'scalar',
  'f64',
  'vec',
  'vec64',
  'mat',
  'struct',
  'array',
]);

export function cellOwnBinding(key: CaptureKey, scope: LoweringScope) {
  if (key === THIS_CAPTURE || isOuterThis(key) || counterLoopOf(key) !== undefined)
    return undefined;
  const b = scope.bindingOfDeclaration(key);
  if (b === undefined || b.capture !== undefined || scope.owner() === undefined) return undefined;
  if (isHanded(key, scope)) return undefined;
  if (b.reference === true && !isParameterDeclaration(key)) return undefined;
  if ((b.kind !== 'local' && b.kind !== 'param') || !cellableKinds.has(b.type.kind)) {
    return undefined;
  }
  if (isParameterDeclaration(key) && !isValueType(b.type)) return undefined;
  if (!isFixedSize(b.type)) return undefined;
  return b;
}

export interface HeldCaptures {
  readonly values: Expr[];
  readonly slots: CaptureSlot[];
}

export function heldCaptureValues(
  decl: FuncDecl,
  shown: string,
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  structName: string,
): HeldCaptures | undefined {
  const keys = scope.capturesOf(decl.name);
  const celled = new Map<number, Binding>();
  const shared = new Map<number, { readonly binding: Binding; readonly changed: boolean }>();
  let pending = false;
  for (const [i, key] of keys.entries()) {
    const problem = captureProblem(decl, i, key, node, scope);
    const theirs = sharedBinding(key, scope);
    const changed = problem?.reason === 'written';
    if (theirs !== undefined && isFixedSize(theirs.type)) {
      const indexed = isIndexed(sourceFile, scope.owner()!.name, irNameOf(theirs));
      if (problem !== undefined || indexed) shared.set(i, { binding: theirs, changed });
      continue;
    }
    if (problem === undefined) continue;
    const own = cellOwnBinding(key, scope);
    if (own === undefined) {
      refuseHeldCapture(problem, shown, node, sourceFile, diagnostics);
      return undefined;
    }
    celled.set(i, own);
    if (!isCelled(sourceFile, key as Node)) {
      wantCell(sourceFile, key as Node);
      pending = true;
    }
  }
  if (pending) return undefined;
  const values = captureArguments(decl, shown, node, sourceFile, scope, diagnostics);
  if (values === undefined) return undefined;
  const slots: CaptureSlot[] = [];
  for (const [i, value] of values.entries()) {
    const own = celled.get(i);
    const theirs = shared.get(i);
    if (own !== undefined) {
      const irName = irNameOf(own);
      const site = keys[i] as Node;
      noteHolder(site, shown);
      noteCelled(scope.owner()!.name, { irName, type: own.type, site, checked: shown });
      values[i] = { op: 'varref', type: u32T, name: cellIndexName(irName) };
      slots.push({ type: u32T, cell: own.type });
    } else if (theirs !== undefined) {
      const at = { node, shown, structName };
      const held = holdShared(
        theirs.binding,
        value,
        keys[i]!,
        theirs.changed,
        at,
        sourceFile,
        scope,
      );
      values[i] = held.value;
      slots.push(held.slot);
    } else if (!isValueType(value.type)) {
      refuseHeldCapture(
        { name: authorTypeText(value.type), reason: 'object' },
        shown,
        node,
        sourceFile,
        diagnostics,
      );
      return undefined;
    } else if (holdsItself([value], structName, sourceFile, (n) => scope.structByName(n))) {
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
  node: Node,
  sourceFile: SourceFile,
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
  sourceFile: SourceFile,
  structByName: (name: string) => StructDecl | undefined,
): boolean {
  const seen = new Set<string>();
  const holds = (t: ShaderType): boolean => {
    if (t.kind === 'array') return holds(t.elem);
    if (t.kind !== 'struct') return false;
    if (t.name === target) return true;
    if (seen.has(t.name)) return false;
    seen.add(t.name);
    const inner = isFunctionValue(t)
      ? slotLayoutOf(sourceFile, t.name).slots
      : (structByName(t.name)?.fields.map((f) => f.type) ?? []);
    return inner.some(holds);
  };
  return captured.some((c) => holds(c.type));
}
