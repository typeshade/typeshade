import type { CallExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { f32T, f64T } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { reportIntLitRange, retargetIntLitCtx } from '../../lit-coerce.js';
import type { VecCtorElem } from '../constructors.js';
import { pushDiag } from '../push-diag.js';
import { SHORT_SUFFIX, TYPE_ARG_ELEM } from './call-spellings.js';
import {
  ctorElemType,
  ctorZero,
  flattenF64VectorArgs,
  isConvertibleVector,
  isVectorCtorArg,
  isVectorCtorScalar,
  vectorComponentCount,
  vectorCtorType,
} from './vector-ctor.js';

export function lowerVectorCtor(
  ctorName: string,
  named: { readonly n: 2 | 3 | 4; readonly elem: VecCtorElem },
  args: Expr[],
  node: CallExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  let ctor = named;
  const written = node.typeArguments?.[0]?.getText(sourceFile);
  if (written !== undefined) {
    const elem = TYPE_ARG_ELEM[written];
    if (elem === undefined) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `vec${ctor.n}<${written}> is not a vector element type; write vec${ctor.n}<f32>, ` +
          `<i32>, <u32> or <bool>, or the short form vec${ctor.n}${SHORT_SUFFIX[ctor.elem] ?? ''}.`,
        TS_CODES.UNKNOWN_TYPE,
      );
      return undefined;
    }
    if (!/^vec[234]$/.test(ctorName) && elem !== ctor.elem) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${ctorName}<${written}> names two element types; ${ctorName} is already ` +
          `${ctor.elem}. Write vec${ctor.n}<${written}> or ${ctorName}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (args.some((a) => a.type.kind === 'vec' || a.type.kind === 'vec64')) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `vec${ctor.n}<${written}> takes scalar components; to build one from a vector, ` +
          `write the short name: vec${ctor.n}${SHORT_SUFFIX[elem] ?? ''}(...).`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    ctor = { n: ctor.n, elem };
  }
  const vc: { readonly n: 2 | 3 | 4; readonly elem: VecCtorElem } = ctor;
  const spelled = written === undefined ? ctorName : `${ctorName}<${written}>`;
  if (node.arguments.length === 0) {
    const zero = ctorZero(vc.elem);
    if (!zero) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${spelled}() has no zero-value form; write vec${vc.n}f64(f64(0.)).`,
        TS_CODES.ARITY_MISMATCH,
      );
      return undefined;
    }
    return {
      op: 'construct',
      type: vectorCtorType(vc.n, vc.elem),
      args: Array.from({ length: vc.n }, () => zero),
    };
  }
  const elem = ctorElemType(vc.elem);
  if (elem) {
    for (let i = 0; i < args.length; i++) {
      args[i] = retargetIntLitCtx(args[i]!, node.arguments[i]!, elem);
      args[i] =
        reportIntLitRange(args[i]!, node.arguments[i]!, elem, sourceFile, diagnostics) ?? args[i]!;
    }
  }
  if (args.length === 1 && isVectorCtorScalar(args[0]!.type, vc.elem)) {
    return { op: 'construct', type: vectorCtorType(vc.n, vc.elem), args: [args[0]!] };
  }
  if (vc.elem === 'f64' && args.length === 1 && isVectorCtorScalar(args[0]!.type, 'f32')) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${spelled} splats an f64; got f32. Widen the scalar first: vec${vc.n}f64(f64(x)).`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  if (args.length === 1 && isConvertibleVector(args[0]!.type, vc)) {
    return { op: 'construct', type: vectorCtorType(vc.n, vc.elem), args };
  }
  const from = args[0];
  if (args.length === 1 && from !== undefined && from.type.kind === 'vec64') {
    if (ctor.elem === 'f32' && from.type.n === ctor.n) {
      return {
        op: 'construct',
        type: vectorCtorType(ctor.n, 'f32'),
        args: Array.from({ length: ctor.n }, (_, i): Expr => ({
          op: 'call',
          type: f32T,
          fn: 'f32',
          args: [{ op: 'member', type: f64T, base: from, field: 'xyzw'[i]! }],
        })),
      };
    }
    if (ctor.elem !== 'f64') {
      const written = node.expression.getText(sourceFile);
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${written}(${authorTypeText(from.type)}) — an emulated-double vector narrows to f32 lane ` +
          `by lane and to nothing else; write vec${from.type.n}(v)` +
          (ctor.elem === 'f32'
            ? ' of its own width.'
            : ` and cast that, e.g. ${written}(vec${from.type.n}(v)).`),
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
  }
  const ctorArgs = vc.elem === 'f64' ? flattenF64VectorArgs(args) : args;
  if (vectorComponentCount(ctorArgs) !== vc.n) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'Vector constructor component count mismatch.',
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const badArg = ctorArgs.find((arg) => !isVectorCtorArg(arg.type, vc.elem));
  if (badArg) {
    const widens =
      vc.elem === 'f64' &&
      ctorArgs.every(
        (arg) => isVectorCtorArg(arg.type, 'f64') || isVectorCtorScalar(arg.type, 'f32'),
      );
    const widened = 'xyzw'
      .slice(0, vc.n)
      .split('')
      .map((c) => `f64(${c})`)
      .join(', ');
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      widens
        ? `${spelled} takes f64 components; got f32. ` +
            `Widen each f32 component first, e.g. vec${vc.n}f64(${widened}).`
        : `Vector constructor element type mismatch: expected ${vc.elem}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { op: 'construct', type: vectorCtorType(vc.n, vc.elem), args: ctorArgs };
}
