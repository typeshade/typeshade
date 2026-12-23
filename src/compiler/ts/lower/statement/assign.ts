import { writesLanesOf } from '../../sequence/moved.js';
import { noteStoredType } from '../../use-inference.js';
import { noteAssignedTag } from '../../union/assigned.js';
import { declaredWithoutType } from '../../abstract-const.js';
import { assignedReadings } from '../../abstract-const/assigned-readings.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { ArrayLiteralExpression, Expression, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isOmittedExpression,
  isParenthesizedExpression,
  isSpreadElement,
} from 'typescript/ast/is';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { isVec, u32T, type ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { LoweringScope, authorTypeText, cloneIr } from '../../context.js';
import { parseSwizzle } from '../../swizzle.js';
import { lowerAccessorTarget, refuseReadonlyWrite } from '../class-access.js';
import type { AccessorTarget } from '../class-access/accessor-target.js';
import { numericMismatch } from '../../numeric.js';
import {
  isIntScalar,
  kindlessDeclaration,
  markReadingsWith,
  readingsOf,
  retargetIntLitCtx,
  reportIntLitRange,
} from '../../lit-coerce.js';
import { lowerExpression } from '../expression.js';
import { lowerIntoPlace, readsCounterAs } from '../counter-reading.js';
import { withSpan } from '../../span.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { truncate } from './truncate.js';
import { refuseAliasedList } from './list-alias.js';
import { storeFromList } from './list-source.js';
import { lowerLValue } from './lvalue.js';
import { repeatedAssign } from './repeated-assign.js';
import { undecidedTarget } from './undecided-target.js';

function readsNoPlace(e: Expr): boolean {
  switch (e.op) {
    case 'lit':
    case 'constref':
    case 'overrideref':
    case 'varref':
    case 'param':
      return true;
    case 'binop':
    case 'compare':
      return readsNoPlace(e.a) && readsNoPlace(e.b);
    case 'unop':
      return readsNoPlace(e.a);
    default:
      return false;
  }
}

function bindIndexes(e: Expr, scope: LoweringScope, out: Stmt[]): Expr {
  switch (e.op) {
    case 'member':
      return { ...e, base: bindIndexes(e.base, scope, out) };
    case 'index': {
      const base = bindIndexes(e.base, scope, out);
      if (readsNoPlace(e.idx) && !scope.runsCode(e.idx)) return { ...e, base };
      const name = scope.defineTemp('_swi', e.idx.type);
      out.push({ s: 'let', name, expr: e.idx });
      return { ...e, base, idx: { op: 'varref', type: e.idx.type, name } };
    }
    default:
      return e;
  }
}

export function splitSwizzleWrite(
  stmt: Stmt | undefined,
  scope: LoweringScope,
): Stmt | Stmt[] | undefined {
  if (stmt === undefined || (stmt.s !== 'assign' && stmt.s !== 'assignOp')) return stmt;
  const t = stmt.target;
  if (t.op !== 'member' || !isVec(t.base.type) || t.field.length < 2) return stmt;
  const out: Stmt[] = [];
  const base = bindIndexes(t.base, scope, out);
  const read: Expr = { ...t, base };
  const value: Expr =
    stmt.s === 'assign'
      ? stmt.expr
      : { op: 'binop', type: t.type, bop: stmt.bop, a: read, b: stmt.expr };
  const snap = scope.defineTemp('_sw', t.type);
  out.push({ s: 'let', name: snap, expr: value });
  const lanes = 'xyzw';
  [...t.field].forEach((letter, i) => {
    const one = parseSwizzle(t.base.type, letter);
    if (!one.ok) return;
    out.push({
      s: 'assign',
      target: { op: 'member', type: one.type, base, field: letter },
      expr: {
        op: 'member',
        type: one.type,
        base: { op: 'varref', type: t.type, name: snap },
        field: lanes[i]!,
      },
    });
  });
  writesLanesOf(snap, out.slice(-1 - t.field.length));
  return out;
}

export function lowerListAssign(
  left: ArrayLiteralExpression,
  right: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] | undefined {
  const bad = left.elements.find(
    (e) => isSpreadElement(e) || isOmittedExpression(e) || isBinaryExpression(e),
  );
  if (bad !== undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      left,
      'A list assignment takes a name, a field or an element at each place: no rest element, no ' +
        'hole and no default. Write one assignment for that place.',
      TS_CODES.ASSIGN_TARGET,
    );
    return undefined;
  }
  const places: Expr[] = [];
  for (const target of left.elements) {
    const place = lowerLValue(target, sourceFile, scope, diagnostics);
    if (!place || refuseReadonlyWrite(place, target, sourceFile, scope, diagnostics)) {
      return undefined;
    }
    places.push(place);
  }
  const context: ShaderType | undefined =
    places[0] === undefined
      ? undefined
      : { kind: 'array', elem: places[0].type, size: places.length };
  const value = lowerExpression(right, sourceFile, scope, diagnostics, context);
  if (!value) return undefined;
  if (
    value.type.kind !== 'array' ||
    value.type.size === undefined ||
    value.type.size < left.elements.length
  ) {
    pushDiag(
      diagnostics,
      sourceFile,
      right,
      `A list assignment of ${String(left.elements.length)} names needs an array of at least ` +
        `${String(left.elements.length)} elements, and "${truncate(right.getText(sourceFile))}" ` +
        `is ${authorTypeText(value.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const elem = value.type.elem;
  for (const [i, target] of left.elements.entries()) {
    const place = places[i]!;
    if (typeKey(place.type) !== typeKey(elem)) {
      pushDiag(
        diagnostics,
        sourceFile,
        target,
        `"${truncate(target.getText(sourceFile))}" is ${authorTypeText(place.type)}, and the ` +
          `list gives ${authorTypeText(elem)} at place ${String(i)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
  }
  if (refuseAliasedList(places, value, right, sourceFile, scope, diagnostics)) return undefined;
  return storeFromList(places, value, scope, (list) =>
    left.elements.map((target, i) => {
      const idx: Expr = { op: 'lit', type: u32T, value: i };
      const expr: Expr = { op: 'index', type: elem, base: list, idx };
      return withSpan<Stmt>({ s: 'assign', target: cloneIr(places[i]!), expr }, sourceFile, target);
    }),
  );
}

export function lowerAssign(
  left: Expression,
  right: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const accessor = lowerAccessorTarget(left, false, sourceFile, scope, diagnostics);
  if (accessor === undefined) return undefined;
  const target =
    accessor === 'not-an-accessor'
      ? lowerLValue(left, sourceFile, scope, diagnostics, false, true)
      : undefined;
  if (accessor === 'not-an-accessor' && !target) return undefined;
  if (target && refuseReadonlyWrite(target, left, sourceFile, scope, diagnostics)) return undefined;
  const want = target?.type ?? (accessor as AccessorTarget).type;
  const inner = isParenthesizedExpression(left) ? left.expression : left;
  const bound = isIdentifier(inner) ? scope.resolve(inner.text) : undefined;
  const stated =
    bound === undefined ||
    (bound.inferred === undefined &&
      !(isIdentifier(inner) && declaredWithoutType(inner)) &&
      (target?.op !== 'varref' || kindlessDeclaration(scope.resolveIr(target.name)) === undefined));
  const context = stated || !isIntScalar(want) ? want : undefined;
  const place = undecidedTarget(left, scope, target) === undefined ? context : undefined;
  let value =
    place !== undefined
      ? lowerIntoPlace(right, place, sourceFile, scope, diagnostics)
      : lowerExpression(right, sourceFile, scope, diagnostics, context);
  if (!value) return undefined;
  value = retargetIntLitCtx(value, right, want, stated);
  value = reportIntLitRange(value, right, want, sourceFile, diagnostics) ?? value;
  const untyped = isIdentifier(inner) && declaredWithoutType(inner);
  if (untyped && target?.op === 'varref' && !readsCounterAs(place, right, scope)) {
    markReadingsWith(
      scope.resolveIr(target.name),
      readingsOf(value, (n) => scope.resolveIr(n)) ?? assignedReadings(right),
    );
  }
  noteStoredType(undecidedTarget(left, scope, target), value, value.type);
  if (typeKey(want) !== typeKey(value.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      right,
      numericMismatch('assign', want, value.type),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  noteAssignedTag(right.parent, value);
  if (target) return repeatedAssign(target, value, scope) ?? { s: 'assign', target, expr: value };
  return (accessor as AccessorTarget).write(value);
}
