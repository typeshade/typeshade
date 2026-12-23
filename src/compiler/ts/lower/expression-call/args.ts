import { readsUntypedInteger } from '../../untyped-integer.js';
import {
  abstractLiteralOf,
  besideI32Readings,
  isAbstractRead,
  noteIntegerRead,
} from '../../abstract-const.js';
import type { CallExpression, Expression, SourceFile } from 'typescript/ast';
import { isNumericLiteral, isPrefixUnaryExpression } from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { f32T, i32T, u32T } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import {
  foldNumericLit,
  isKindlessBitwise,
  reportIntLitRange,
  retargetIntLit,
} from '../../lit-coerce.js';
import { selectArmNodes, stripParens } from '../../select-arms.js';
import { TS_CODES } from '../../codes.js';
import { noteDemand } from '../../use-inference.js';
import { lowerCounterAs, readsCounterAs } from '../counter-reading.js';
import { pushDiag } from '../push-diag.js';

export const absPeerKey = (a: Expr, arg: Expression, callee: string): string =>
  callee === 'abs' &&
  /^vec[234]<i32>$/.test(typeKey(a.type)) &&
  besideI32Readings(arg, callee)?.noEdit === true
    ? 'i32'
    : typeKey(a.type);

export function foldConstComponent(arg: Expr, scope: LoweringScope): Expr {
  if (arg.op === 'constref') {
    const binding = scope.resolveModuleValue(arg.name);
    if (binding?.kind === 'module' && typeof binding.constValue === 'number') {
      return { op: 'lit', type: arg.type, value: binding.constValue };
    }
  }
  return foldNumericLit(arg);
}

function elemNameOf(t: ShaderType): string {
  return t.kind === 'scalar'
    ? t.scalar
    : t.kind === 'vec'
      ? t.elem
      : t.kind === 'f64' || t.kind === 'vec64'
        ? 'f64'
        : authorTypeText(t);
}

export function vecArg(
  id: string,
  tex: Extract<ShaderType, { kind: 'texture' | 'depth-texture' | 'storage-texture' }>,
  arg: Expr,
  node: Expression,
  what: 'coordinate' | 'gradient',
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const want =
    tex.dim === '1d'
      ? 1
      : tex.dim === '2d' || tex.dim === '2d-array' || tex.dim === '2d-ms'
        ? 2
        : 3;
  const n =
    arg.type.kind === 'vec' || arg.type.kind === 'vec64'
      ? arg.type.n
      : arg.type.kind === 'scalar' || arg.type.kind === 'f64'
        ? 1
        : 0;
  if (n !== want) {
    const shape =
      want === 1
        ? `single ${id === 'textureLoad' ? 'integer' : 'f32'} ${what}`
        : (tex.dim === 'cube' || tex.dim === 'cube-array') && what === 'coordinate'
          ? 'vec3 direction'
          : `vec${want} ${what}`;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} on a ${authorTypeText(tex)} takes a ${shape}; got ${authorTypeText(arg.type)}.`,
      TS_CODES.TEXTURE_ARGUMENT,
    );
    return false;
  }
  const wantInt = what === 'coordinate' && (id === 'textureLoad' || id === 'textureStore');
  const elem = elemNameOf(wantInt ? retargetPositionArms(arg, node, i32T).type : arg.type);
  const ok = wantInt ? elem === 'i32' || elem === 'u32' : elem === 'f32';
  if (ok || (wantInt && isBareNumber(node))) return true;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    wantInt
      ? `${id} on a ${authorTypeText(tex)} takes an integer ${what}, an i32 or a u32; got ` +
          `${authorTypeText(arg.type)}.`
      : `${id} on a ${authorTypeText(tex)} takes an f32 ${what}; got ${authorTypeText(arg.type)}.`,
    TS_CODES.TEXTURE_ARGUMENT,
  );
  return false;
}

function isBareNumber(node: Expression): boolean {
  const inner = isPrefixUnaryExpression(node) ? node.operand : node;
  return isNumericLiteral(inner) || isAbstractRead(inner);
}

function argText(node: Expression, sourceFile: SourceFile): string {
  const text = node.getText(sourceFile).replace(/\s+/g, ' ').trim();
  return text.length > 24 ? `${text.slice(0, 24).trimEnd()}…` : text;
}

export function floatArg(
  id: string,
  arg: Expr,
  node: Expression,
  what: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (readsCounterAs(f32T, node, scope)) {
    return lowerCounterAs(node, f32T, sourceFile, scope, diagnostics);
  }
  const lit = foldNumericLit(arg);
  if (isBareNumber(node) && lit.op === 'lit' && typeof lit.value === 'number')
    return typeKey(lit.type) === 'f32' ? arg : { op: 'lit', type: f32T, value: lit.value };
  if (typeKey(arg.type) === 'f32') return arg;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `${id} ${what} must be an f32; got ${authorTypeText(arg.type)}. Write f32(${argText(node, sourceFile)}).`,
    TS_CODES.TEXTURE_ARGUMENT,
  );
  return undefined;
}

function negativeLiteralArm(expr: Expr): number | undefined {
  if (expr.op === 'select')
    return negativeLiteralArm(expr.ifTrue) ?? negativeLiteralArm(expr.ifFalse);
  return expr.op === 'lit' && typeof expr.value === 'number' && expr.value < 0
    ? expr.value
    : undefined;
}

function wholeNumberMessage(what: string, value: number): string {
  return (
    `A texture ${what} must be a whole number of 0 or more, got ${String(value)}. ` +
    `WGSL rejects a fractional or negative one and GLSL ES 3.00 silently rounds it, ` +
    `so the two targets would disagree.`
  );
}

function armsOf(arg: Expr, node: Expression): Expression | undefined {
  const inner = stripParens(node);
  return arg.op === 'select' && selectArmNodes(arg, inner) !== undefined ? inner : undefined;
}

export function retargetPositionArms(arg: Expr, node: Expression, want: ShaderType): Expr {
  const inner = armsOf(arg, node);
  return inner === undefined ? arg : retargetIntLit(arg, inner, want);
}

function takePositionArms(
  arg: Expr,
  node: Expression,
  want: ShaderType,
  what: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const inner = armsOf(arg, node);
  if (inner === undefined) return arg;
  if (reportIntLitRange(arg, inner, want, sourceFile, diagnostics)) return undefined;
  const retargeted = readsUntypedInteger(arg) ? arg : retargetIntLit(arg, inner, want);
  const key = typeKey(retargeted.type);
  if (key !== 'i32' && key !== 'u32') return arg;
  const negative = negativeLiteralArm(retargeted);
  if (negative === undefined) return retargeted;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    wholeNumberMessage(what, negative),
    TS_CODES.TEXTURE_ARGUMENT,
  );
  return undefined;
}

export function intArg(
  id: string,
  argWritten: Expr,
  node: Expression,
  want: ShaderType,
  what: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const arg = takePositionArms(argWritten, node, want, what, sourceFile, diagnostics);
  if (arg === undefined) return undefined;
  if (arg.type.kind === 'f64' || arg.type.kind === 'vec64') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `A texture ${what} must be an i32 or u32; got ${authorTypeText(arg.type)}. An emulated double ` +
        `narrows to f32 first, so write i32(f32(x)).`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  noteDemand(arg, 'int');
  const lit = foldNumericLit(abstractLiteralOf(arg) ?? arg);
  if (!isBareNumber(node) || lit.op !== 'lit' || typeof lit.value !== 'number') {
    const key = typeKey(arg.type);
    if (key === 'i32' || key === 'u32') return arg;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} ${what} must be an i32 or a u32; got ${authorTypeText(arg.type)}. ` +
        `Write ${authorTypeText(want)}(${argText(node, sourceFile)}).`,
      TS_CODES.TEXTURE_ARGUMENT,
    );
    return undefined;
  }
  const v = lit.value;
  noteIntegerRead(node, typeKey(want) === 'u32' ? 'u32' : 'i32');
  if (!Number.isInteger(v) || v < 0) {
    pushDiag(diagnostics, sourceFile, node, wholeNumberMessage(what, v), TS_CODES.TEXTURE_ARGUMENT);
    return undefined;
  }
  if (typeKey(lit.type) === 'i32' || typeKey(lit.type) === 'u32') return lit;
  return { op: 'lit', type: want, value: v };
}

export function dimsArgs(
  id: string,
  args: readonly Expr[],
  node: CallExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr[] | undefined {
  if (args.length === 1) return [...args];
  if (args.length !== 2) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} on a ${authorTypeText(args[0]!.type)} expects 1 argument(s), or 2 with an explicit mip ` +
        `level, got ${args.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const level = intArg(
    id,
    args[1]!,
    node.arguments[1]!,
    u32T,
    'mip level',
    sourceFile,
    diagnostics,
  );
  return level ? [args[0]!, level] : undefined;
}

export function arity(
  id: string,
  args: readonly Expr[],
  want: number,
  node: CallExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (args.length === want) return true;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `${id} on a ${authorTypeText(args[0]!.type)} expects ${want} argument(s), got ${args.length}.`,
    TS_CODES.ARITY_MISMATCH,
  );
  return false;
}

export function isTypedU32(e: Expr): boolean {
  return typeKey(e.type) === 'u32' && !isKindlessBitwise(e) && e.op !== 'lit';
}
