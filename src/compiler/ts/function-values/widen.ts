// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { setOrigin } from './identity/origin.js';
import type { Expression, SourceFile } from 'typescript/ast';
import { isArrayLiteralExpression, isIdentifier } from 'typescript/ast/is';
import { madeName } from '../../../core/ir/marked-names.js';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { boolT, u32T, type ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { keepsIds, keyFlow } from '../key-flow.js';
import { convertOptional } from '../lower/optional-values.js';
import {
  absentOf,
  isOptional,
  logicalTypeKey as typeKey,
  notOf,
  optionalAbsence,
  optionalInner,
  presentFlagOf,
  presentOf,
  valueOf,
} from '../optional.js';
import { settleUnionRead } from '../union/read.js';
import type { HeldCaptures } from './captured.js';
import { holdsItself } from './held-types.js';
import { adapts, dropsOnly, sameButForKeys, staysOneFunction } from './adapts.js';
import { declaredOmittable } from './declared-omittable.js';
import { inOtherStruct } from './other-struct.js';
import { otherKeysSentence, refusedForNow } from './refused-for-now.js';
import { newCell } from './cells/registry.js';
import { functionValueSignature, isFunctionValue, type FunctionSignature } from './registry.js';
import { heldMemberCalls, heldSwitch, lowerFunctionValue, lowerHeldCall } from './value.js';
import { wantedFunctionType } from './wanted.js';

const HELD = madeName('callback_held');
const MADE = 'fewer_value';

interface Site {
  readonly node: Expression;
  readonly sourceFile: SourceFile;
  readonly scope: LoweringScope;
  readonly diagnostics: TsCompilerDiagnostic[];
}

export function asType(value: Expr, to: ShaderType, site: Site): Expr | undefined {
  const { node, sourceFile, scope, diagnostics } = site;
  if (typeKey(value.type) === typeKey(to)) {
    const flow = keyFlow(value.type, to);
    if (flow === 'same') return value;
    if (keepsIds(flow)) return { ...value, type: to };
    const message = otherKeysSentence(value.type, to);
    diagnostics.push(makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED));
    return undefined;
  }
  if (isOptional(value.type)) {
    return movesOptional(value.type, to)
      ? wrappedOptional(value, to, site)
      : convertOptional(value, to, node, sourceFile, scope, diagnostics);
  }
  const inner = optionalInner(to) ?? to;
  const fitted =
    typeKey(value.type) === typeKey(inner)
      ? asType(value, inner, site)
      : wrapped(value, inner, () => false, site);
  return fitted === undefined || typeKey(fitted.type) !== typeKey(inner) || inner === to
    ? fitted
    : presentOf(to, fitted);
}

export const settledFunction = (value: Expr, to: ShaderType, site: Site): Expr | undefined =>
  isFunctionValue(optionalInner(value.type) ?? value.type) &&
  isFunctionValue(optionalInner(to) ?? to)
    ? asType(value, to, site)
    : value;

function movesOptional(from: ShaderType, to: ShaderType): boolean {
  const [inner, wanted] = [optionalInner(from), optionalInner(to)];
  const [own, called] = [functionValueSignature(inner), functionValueSignature(wanted)];
  if (own === undefined || called === undefined || typeKey(inner!) === typeKey(wanted!)) {
    return false;
  }
  return (optionalAbsence(from)! & ~optionalAbsence(to)!) === 0 && sameButForKeys(own, called);
}

function wrapperDecl(
  name: string,
  from: ShaderType,
  to: FunctionSignature,
  site: Site,
): FuncDecl | undefined {
  const { node, sourceFile, scope, diagnostics } = site;
  const taken = functionValueSignature(from)!;
  const params = [
    { name: HELD, type: from },
    ...to.params.map((type, i) => ({ name: madeName(`a${String(i)}`), type })),
  ];
  const held: Expr = { op: 'param', type: from, name: HELD };
  const args = taken.params.map((want, i): Expr | undefined => {
    const given = params[i + 1];
    return given === undefined
      ? absentOf(want, optionalInner(want)!, (n) => scope.structByName(n), 1)
      : asType({ op: 'param', ...given }, want, site);
  });
  if (!args.every((a) => a !== undefined)) return undefined;
  let body: Stmt[];
  if (to.ret.kind === 'void') {
    const calls = heldMemberCalls(node, held, sourceFile, scope, diagnostics, args);
    if (calls === undefined || calls.some(({ call }) => call.op !== 'call')) return undefined;
    body = [heldSwitch(held, calls)];
  } else {
    const result = lowerHeldCall(node, held, sourceFile, scope, diagnostics, args);
    const expr = result && asType(result, to.ret, site);
    if (expr === undefined) return undefined;
    body = [{ s: 'return', expr }];
  }
  return { name, params, ret: to.ret, body };
}

function keptValue(
  value: Expr,
  target: string,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): HeldCaptures {
  if (!holdsItself([value], target, sourceFile, (n) => scope.structByName(n))) {
    return { values: [value], slots: [{ type: value.type }] };
  }
  return {
    values: [newCell(value.type, value, node)],
    slots: [{ type: u32T, cell: value.type }],
  };
}

function wrapped(
  value: Expr,
  contextual: ShaderType,
  leftOut: (i: number) => boolean,
  site: Site,
): Expr | undefined {
  const { node, sourceFile, scope, diagnostics } = site;
  const from = functionValueSignature(value.type);
  const to = functionValueSignature(contextual);
  if (from === undefined || to === undefined) return value;
  if (staysOneFunction(from, to)) {
    return inOtherStruct(value, contextual, node, sourceFile, scope);
  }
  if (!adapts(from, to, leftOut)) return value;
  const target = (contextual as { name: string }).name;
  const source = (value.type as { name: string }).name;
  const trial: TsCompilerDiagnostic[] = [];
  const probe = scope.tentatively(() =>
    wrapperDecl(MADE, value.type, to, { ...site, diagnostics: trial }),
  );
  probe.drop();
  if (probe.value === undefined && dropsOnly(from, to)) {
    return inOtherStruct(value, contextual, node, sourceFile, scope);
  }
  if (probe.value === undefined) {
    diagnostics.push(...trial);
    return undefined;
  }
  const built = scope.buildFunction(
    `fewer|${source}|${target}`,
    MADE,
    authorTypeText(contextual),
    [],
    (name) => wrapperDecl(name, value.type, to, site)!,
  );
  if (built === undefined) return undefined;
  setOrigin(built, { kind: 'held', from: source });
  return lowerFunctionValue(
    built,
    node,
    sourceFile,
    scope,
    diagnostics,
    contextual,
    authorTypeText(contextual),
    keptValue(value, target, node, sourceFile, scope),
  );
}

function isNullOf(held: Expr, present: Expr): Expr {
  const absence = optionalAbsence(held.type);
  if (absence === 3) return { op: 'member', type: boolT, base: held, field: 'isNull' };
  return absence === 2 ? notOf(present) : { op: 'lit', type: boolT, value: false };
}

function wrappedOptional(value: Expr, contextual: ShaderType, site: Site): Expr | undefined {
  const held: Expr = { op: 'param', type: value.type, name: HELD };
  const inner = optionalInner(value.type)!;
  const wanted = optionalInner(contextual)!;
  const body = (into: Site): Stmt[] | undefined => {
    const fitted = wrapped(valueOf(held, inner), wanted, () => false, into);
    if (fitted === undefined) return undefined;
    const present = presentFlagOf(held);
    const args = [fitted, present];
    if (optionalAbsence(contextual) === 3) args.push(isNullOf(held, present));
    return [{ s: 'return', expr: { op: 'construct', type: contextual, args } }];
  };
  const probe = site.scope.tentatively(() => body(site));
  probe.drop();
  if (probe.value === undefined) return undefined;
  const kinds = [value.type, contextual].map(
    (t) => `${(t as { name: string }).name}:${optionalAbsence(t)}`,
  );
  const built = site.scope.buildFunction(
    `fewer|${kinds.join('|')}`,
    MADE,
    authorTypeText(contextual),
    [],
    (name) => ({
      name,
      params: [{ name: HELD, type: value.type }],
      ret: contextual,
      body: body(site)!,
    }),
  );
  if (built === undefined) return undefined;
  return { op: 'call', type: contextual, fn: built.name, args: [value], declRef: built };
}

function widen(
  value: Expr,
  node: Expression,
  contextual: ShaderType,
  leftOut: (i: number) => boolean,
  site: Site,
): Expr | undefined {
  if (isOptional(value.type)) {
    return movesOptional(value.type, contextual) ? wrappedOptional(value, contextual, site) : value;
  }
  const wanted = wantedFunctionType(contextual)!;
  if (!isFunctionValue(value.type) || typeKey(value.type) === typeKey(wanted)) return value;
  const named = isIdentifier(node) && site.scope.resolve(node.text) === undefined;
  const [from, to] = [functionValueSignature(value.type)!, functionValueSignature(wanted)];
  if (to === undefined) return value;
  if (isArrayLiteralExpression(node.parent) && !named && !sameButForKeys(from, to)) return value;
  return wrapped(value, wanted, leftOut, site);
}

export function settleRead(
  value: Expr | undefined,
  node: Expression,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const settled = settleUnionRead(value, node, contextual, sourceFile, scope, diagnostics);
  if (settled === undefined || contextual === undefined) return settled;
  const leftOut = declaredOmittable(node, sourceFile, scope);
  return refusedForNow(settled, node, contextual, leftOut, sourceFile, diagnostics)
    ? undefined
    : widen(settled, node, contextual, leftOut, { node, sourceFile, scope, diagnostics });
}
