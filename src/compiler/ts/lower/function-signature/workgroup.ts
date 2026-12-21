import { ModifierFlags } from 'typescript/ast';
import type {
  AccessorDeclaration,
  ArrowFunction,
  CallExpression,
  ConstructorDeclaration,
  Decorator,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  MethodDeclaration,
  Node,
  SourceFile,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isAsExpression,
  isCallExpression,
  isDecorator,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isSatisfiesExpression,
} from 'typescript/ast/is';
import { getCombinedModifierFlags } from 'typescript/ast/utils';
import type { Expr, FuncDecl, StructDecl, WorkgroupShape } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { MAX_WRITTEN_WORKGROUP_SIZE, overDefaultWorkgroupLimit } from '../workgroup-limits.js';
import { TS_CODES, type TsCode } from '../../codes.js';
import { authorTypeText } from '../../context.js';
import { makeDiagnostic } from '../../diagnostic.js';
import { refuseOptionalAt, logicalTypeKey as typeKey } from '../../optional.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import {
  refuseF64EntryIo,
  refuseVertexWithoutPosition,
  isVertexPosition,
  checkStructBuiltinFields,
} from './entry-refusals.js';
import { pushDiag } from '../push-diag.js';
import type { CollectedStruct } from '../../struct-model.js';
import { declaredNameOf } from '../../syntax/declared-name.js';

export type FunctionNode =
  | FunctionDeclaration
  | MethodDeclaration
  /** A getter or a setter, which is a method of its class once lowered (Rule 8.11). */
  | AccessorDeclaration
  | ConstructorDeclaration
  /** A local function: `const f = (x: f32): f32 => ...` and the `function (x) { ... }` spelling
   *  of it (roadmap 0.3 item T7, #92). Both carry `parameters`, an optional `type` and a
   *  `body`, and an arrow's body may be an expression rather than a block. */
  | ArrowFunction
  | FunctionExpression;

export function isExported(node: FunctionDeclaration): boolean {
  return (getCombinedModifierFlags(node) & ModifierFlags.Export) !== 0;
}

export interface ScopedConst {
  readonly name: string;
  readonly type: ShaderType;
  readonly cpuValue?: number | boolean;
  readonly wgslValue?: number;
  readonly valueExpr?: Expr;
}

export interface KernelWorkgroupAttr {
  readonly anchor: Decorator | CallExpression;
  readonly size?: number;
  readonly further?: readonly Decorator[];
}

export function kernelWorkgroupOf(
  d: Decorator | CallExpression,
  consts: readonly ScopedConst[],
): KernelWorkgroupAttr {
  const unwrap = (e: Expression): Expression => {
    let out = e;
    while (isParenthesizedExpression(out) || isAsExpression(out) || isSatisfiesExpression(out))
      out = out.expression;
    return out;
  };
  const args = isDecorator(d)
    ? isCallExpression(d.expression)
      ? d.expression.arguments
      : undefined
    : d.arguments.slice(0, 1);
  if (args === undefined || args.length !== 1) return { anchor: d };
  const arg = unwrap(args[0]!);
  if (!isArrayLiteralExpression(arg) || arg.elements.length !== 1) return { anchor: d };
  const element = unwrap(arg.elements[0]!);
  if (isNumericLiteral(element)) {
    const n = Number(element.text);
    return Number.isInteger(n) && n > 0 && n <= MAX_WRITTEN_WORKGROUP_SIZE
      ? { anchor: d, size: n }
      : { anchor: d };
  }
  if (isIdentifier(element)) {
    const constant = consts.find((c) => c.name === element.text);
    const value = constant?.cpuValue;
    if (
      constant?.type.kind === 'scalar' &&
      (constant.type.scalar === 'u32' || constant.type.scalar === 'i32') &&
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value > 0
    )
      return { anchor: d, size: value };
  }
  return { anchor: d };
}

export function settleKernelWorkgroup(
  attr: KernelWorkgroupAttr,
  node: FunctionDeclaration,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  kernel: boolean,
): number | undefined {
  const d = attr.anchor;
  const call = isCallExpression(d);
  const once = (
    message: string,
    code: TsCode,
    category: TsCompilerDiagnostic['category'] = 'error',
    at: Node = d,
  ) => {
    const start = at.getStart(sourceFile);
    if (diagnostics.some((x) => x.start === start && x.message === message)) return;
    diagnostics.push(makeDiagnostic(sourceFile, at, message, code, category));
  };
  const further = attr.further ?? [];
  if (!kernel || !isExported(node)) {
    for (const at of [d, ...further])
      once(
        `"workgroup_size" applies to a kernel function only: an exported function that takes an array with no size (Rule 8.22). Declare "${node.name?.text ?? 'this function'}" without it.`,
        TS_CODES.ATTRIBUTE_NAME,
        'error',
        at,
      );
    return undefined;
  }
  for (const second of further) {
    const written = second.getText(sourceFile);
    once(
      `"${written}" is a second "@workgroup_size" on "${node.name?.text ?? 'this function'}", ` +
        `after "${d.getText(sourceFile)}": a function takes at most one "@workgroup_size([n])"; ` +
        `delete "${written}" (Rule 8.22).`,
      TS_CODES.ATTRIBUTE_NAME,
      'error',
      second,
    );
  }
  if (attr.size === undefined) {
    const args = call
      ? d.arguments.slice(0, 1)
      : isCallExpression(d.expression)
        ? d.expression.arguments
        : [];
    const written =
      args.length === 0 ? d.getText(sourceFile) : args.map((a) => a.getText(sourceFile)).join(', ');
    once(
      `workgroup_size takes an array of one whole number, as "@workgroup_size([64])", or a module constant in it, as "@workgroup_size([TILE])"; "${written}" is not one.`,
      TS_CODES.WORKGROUP_ARG,
    );
    return undefined;
  }
  const shape: WorkgroupShape = [attr.size, 1, 1];
  const over = overDefaultWorkgroupLimit(shape);
  if (over !== undefined)
    once(
      `workgroup_size shape [${attr.size}, 1, 1] ${over}. WebGPU guarantees no more, so a device requested without raising that limit refuses the pipeline.`,
      TS_CODES.WORKGROUP_SHAPE,
      'warning',
    );
  return attr.size;
}

export function settleInferredEntryResult(
  stub: FuncDecl,
  node: FunctionNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[],
  failed: boolean,
): void {
  const ret = stub.ret;
  const anchor = declaredNameOf(node) ?? node;
  const decl = stub as {
    retAttr?: string;
    retBuiltin?: string;
  };
  if (stub.stage === 'compute') {
    if (typeKey(ret) !== 'void') {
      pushDiag(
        diagnostics,
        sourceFile,
        anchor,
        `Entry function "${stub.name}" is a compute entry, and a compute entry returns nothing ` +
          `(WGSL): it returns ${authorTypeText(ret)}. Write the value to a storage binding.`,
        TS_CODES.RETURN_SHAPE,
      );
    }
    return;
  }
  if (typeKey(ret) === 'void') {
    if (stub.stage === 'vertex' && !failed) {
      refuseVertexWithoutPosition(ret, node, stub.name, sourceFile, diagnostics, structs);
    }
    return;
  }
  const declOf = (n: string): StructDecl | undefined =>
    structs.find((c) => c.decl.name === n)?.decl;
  if (
    refuseOptionalAt(
      ret,
      anchor,
      "an entry point's result",
      sourceFile,
      diagnostics,
      authorTypeText,
      declOf,
    )
  )
    return;
  if (
    refuseF64EntryIo(
      ret,
      `The return of entry "${stub.name}"`,
      'varying',
      anchor,
      sourceFile,
      diagnostics,
    )
  )
    return;
  if (ret.kind === 'struct') {
    checkStructBuiltinFields(
      diagnostics,
      sourceFile,
      anchor,
      ret.name,
      structs,
      stub.stage!,
      'output',
    );
  }
  if (stub.stage === 'vertex' && isVertexPosition(ret)) {
    decl.retAttr = '@builtin(position)';
    decl.retBuiltin = 'position';
  }
  if (stub.stage === 'fragment' && (ret.kind === 'scalar' || ret.kind === 'vec')) {
    decl.retAttr = '@location(0)';
  }
  if (stub.stage === 'vertex') {
    refuseVertexWithoutPosition(ret, node, stub.name, sourceFile, diagnostics, structs);
  }
}
