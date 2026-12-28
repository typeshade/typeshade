import type { CallExpression, SourceFile } from 'typescript/ast';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import {
  f32T,
  u32T,
  vec2fT,
  vec2uT,
  vec3fT,
  vec3uT,
  vec4fT,
  vec4uT,
} from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText } from '../../context.js';
import { retargetIntLitCtx } from '../../lit-coerce.js';
import { PACKED_4X8_IDS } from '../../../../core/intrinsics.js';
import { TS_CODES } from '../../codes.js';
import { BIT_BUILTINS, PACKED_DOTS } from '../../builtin-names.js';
import { own } from '../../own-row.js';
import { pushDiag } from '../push-diag.js';

const QUANTIZE_ID: Readonly<Record<number, string>> = {
  1: 'quantizeToF16',
  2: 'quantizeToF16Vec2',
  3: 'quantizeToF16Vec3',
  4: 'quantizeToF16Vec4',
};

const BITCAST_ID: Readonly<
  Record<
    string,
    {
      readonly id: string;
      readonly to: ShaderType;
      readonly from: ShaderType;
      readonly article: string;
    }
  >
> = {
  u32: { id: 'bitcastU32', to: u32T, from: f32T, article: 'an' },
  f32: { id: 'bitcastF32', to: f32T, from: u32T, article: 'a' },
  vec2u: { id: 'bitcastVec2U32', to: vec2uT, from: vec2fT, article: 'a' },
  vec3u: { id: 'bitcastVec3U32', to: vec3uT, from: vec3fT, article: 'a' },
  vec4u: { id: 'bitcastVec4U32', to: vec4uT, from: vec4fT, article: 'a' },
  vec2: { id: 'bitcastVec2F32', to: vec2fT, from: vec2uT, article: 'a' },
  vec3: { id: 'bitcastVec3F32', to: vec3fT, from: vec3uT, article: 'a' },
  vec4: { id: 'bitcastVec4F32', to: vec4fT, from: vec4uT, article: 'a' },
};

export function lowerBitBuiltinCall(
  id: string,
  args: readonly Expr[],
  node: CallExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const dotResult = PACKED_DOTS[id];
  if (dotResult) {
    if (!arityPlain(id, args, 2, node, sourceFile, diagnostics)) return undefined;
    for (const [i, a] of args.entries()) {
      const retyped = retargetIntLitCtx(a, node.arguments[i]!, u32T);
      if (typeKey(retyped.type) !== 'u32') {
        pushDiag(
          diagnostics,
          sourceFile,
          node.arguments[i]!,
          `${id} reads each argument as four packed bytes, so both are u32; ` +
            `argument ${String(i + 1)} is ${authorTypeText(a.type)}. Write u32(x).`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      (args as Expr[])[i] = retyped;
    }
    return { op: 'call', type: dotResult, fn: id, args: [...args] };
  }
  if (!arityPlain(id, args, 1, node, sourceFile, diagnostics)) return undefined;
  const arg = args[0]!;
  if (id === 'bitcast') {
    const written = node.typeArguments?.[0]?.getText(sourceFile);
    const target = written === undefined ? undefined : own(BITCAST_ID, written);
    if (!target) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `bitcast needs the type to read the bits as: u32 or f32, or a vector of them, ` +
          `bitcast<u32>(x), bitcast<f32>(x), bitcast<vec4u>(v), bitcast<vec4>(v)` +
          `${written === undefined ? '' : `; got bitcast<${written}>`}. Those are the element ` +
          `types the IR carries today; the signed forms are not here yet.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (typeKey(arg.type) !== typeKey(target.from)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `bitcast<${written}> reads the bits of ${target.article} ${authorTypeText(target.from)}; got ` +
          `${authorTypeText(arg.type)}. A bitcast reinterprets 32 bits, it does not convert: ` +
          `${written}(x) is the conversion.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return { op: 'call', type: target.to, fn: target.id, args: [arg] };
  }
  if (id === 'quantizeToF16') {
    const n =
      arg.type.kind === 'scalar' && arg.type.scalar === 'f32'
        ? 1
        : arg.type.kind === 'vec' && arg.type.elem === 'f32'
          ? arg.type.n
          : 0;
    if (n === 0) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `quantizeToF16 takes an f32 or a vector of them; got ${authorTypeText(arg.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return { op: 'call', type: arg.type, fn: QUANTIZE_ID[n]!, args: [arg] };
  }
  const sig = BIT_BUILTINS[id]!;
  const fixed = typeKey(sig.arg) === 'u32' ? retargetIntLitCtx(arg, node.arguments[0]!, u32T) : arg;
  if (typeKey(fixed.type) !== typeKey(sig.arg)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} takes a ${authorTypeText(sig.arg)}; got ${authorTypeText(fixed.type)}. WGSL gives it one ` +
        (PACKED_4X8_IDS.has(id)
          ? `overload, and TypeShade emits no GLSL ES 3.00 form of it yet.`
          : `overload, and GLSL ES 3.00 the same.`),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { op: 'call', type: sig.result, fn: id, args: [fixed] };
}

function arityPlain(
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
    `${id} expects ${want} argument(s), got ${args.length}.`,
    TS_CODES.ARITY_MISMATCH,
  );
  return false;
}
