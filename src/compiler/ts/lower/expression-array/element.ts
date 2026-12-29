import { startTagOf } from '../../union/registry.js';
import { SyntaxKind } from 'typescript/ast';
import type { Expression, SourceFile } from 'typescript/ast';
import {
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { zeroArrayOf } from '../../large-zero/marker.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { boolT, f32T, f64T, i32T, u32T } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { isIntegerSelection } from '../../integer-literal-tree.js';
import {
  foldNumericLit,
  isIntScalar,
  reportIntLitRange,
  retargetDeclaredIntLit,
} from '../../lit-coerce.js';
import { retargetIntegerSelection } from '../../retarget-integer-selection.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { vectorCtorType } from '../expression-call/vector-ctor.js';

export function typeArrayElement(
  node: Expression,
  lowered: Expr,
  elem: ShaderType,
  size: number | undefined,
  i: number,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  let out = retargetDeclaredIntLit(retargetIntegerSelection(lowered, node, elem), node, elem);
  if (
    isIntegerSelection(node) &&
    reportIntLitRange(out, node, elem, sourceFile, diagnostics) !== undefined
  ) {
    return undefined;
  }
  if (isBareNumericLiteral(node) && isNumericScalar(elem)) {
    const folded = foldNumericLit(out);
    if (folded.op === 'lit' && typeof folded.value === 'number' && !isIntScalar(elem)) {
      out = { op: 'lit', type: elem, value: folded.value };
    }
  }
  if (typeKey(out.type) !== typeKey(elem)) {
    const castable = (t: ShaderType): boolean =>
      t.kind === 'scalar' || t.kind === 'vec' || t.kind === 'f64' || t.kind === 'vec64';
    const cast = castable(elem) && castable(out.type) ? '; cast it' : '';
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `array<${authorTypeText(elem)}${size === undefined ? '' : `, ${size}`}> element ${i} must be ${authorTypeText(elem)}, got ${authorTypeText(out.type)}. There is no implicit conversion${cast}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return out;
}

function isBareNumericLiteral(node: Expression): boolean {
  if (isParenthesizedExpression(node)) return isBareNumericLiteral(node.expression);
  if (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.MinusToken) {
    return isBareNumericLiteral(node.operand);
  }
  return isNumericLiteral(node);
}

export function zeroOfArrayElement(type: ShaderType, scope: LoweringScope): Expr | undefined {
  switch (type.kind) {
    case 'f64':
      return { op: 'lit', type: f64T, value: 0 };
    case 'scalar': {
      const k = typeKey(type);
      if (k === 'bool') return { op: 'lit', type: boolT, value: false };
      if (k === 'f32') return { op: 'lit', type: f32T, value: 0 };
      if (k === 'i32') return { op: 'lit', type: i32T, value: 0 };
      if (k === 'u32') return { op: 'lit', type: u32T, value: 0 };
      return undefined;
    }
    case 'vec':
    case 'vec64': {
      const lane = zeroOfArrayElement(laneType(type), scope);
      if (!lane) return undefined;
      return { op: 'construct', type, args: Array.from({ length: type.n }, () => lane) };
    }
    case 'mat': {
      const column = zeroOfArrayElement(vectorCtorType(type.rows, type.elem), scope);
      if (!column) return undefined;
      return { op: 'construct', type, args: Array.from({ length: type.cols }, () => column) };
    }
    case 'array': {
      if (type.size === undefined) return undefined;
      const elem = zeroOfArrayElement(type.elem, scope);
      if (!elem) return undefined;
      return zeroArrayOf(type, elem);
    }
    case 'struct': {
      const decl = scope.structByName(type.name);
      if (!decl) return undefined;
      const args: Expr[] = [];
      for (const f of decl.fields) {
        const z =
          (args.length === 0 ? startTagOf(type) : undefined) ?? zeroOfArrayElement(f.type, scope);
        if (!z) return undefined;
        args.push(z);
      }
      return { op: 'construct', type, args };
    }
    default:
      return undefined;
  }
}

function laneType(t: Extract<ShaderType, { kind: 'vec' | 'vec64' }>): ShaderType {
  if (t.kind === 'vec64') return f64T;
  return { kind: 'scalar', scalar: t.elem };
}

export function isNumericScalar(t: ShaderType): boolean {
  const k = typeKey(t);
  return k === 'f32' || k === 'i32' || k === 'u32';
}
