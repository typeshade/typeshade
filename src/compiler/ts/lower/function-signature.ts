import ts from 'typescript';
import type { FuncDecl, OverrideDecl, WorkgroupShape } from '../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import { voidT, type ShaderType } from '../../../core/ir/types.js';
import { workgroupSizeAttr } from '../../../core/ir/workgroup.js';
import { kernelWorkgroups } from '../../../core/kernel-workgroup.js';
import { hasNoWrittenResult } from '../abstract-const.js';
import { TS_CODES } from '../codes.js';
import { parseStage } from './function-signature/stage.js';
import { refuseBareResultAttribute } from './function-signature/bare-result-refusals.js';
import { authorTypeText } from '../context.js';
import { refuseOptionalAt } from '../optional.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { spanOf } from '../span.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import {
  refuseF64EntryIo,
  refuseVertexWithoutPosition,
  isVertexPosition,
  decoratorsOf,
  checkStructBuiltinFields,
} from './function-signature/entry-refusals.js';
export { refuseF64EntryIo, decoratorsOf } from './function-signature/entry-refusals.js';
export type { F64IoPlace } from './function-signature/entry-refusals.js';
import { refuseAtomicDeclaration } from './atomics.js';
import { recordParamDefaults } from './param-defaults.js';
import { returnBuiltinOf, returnLocationAttr } from './return-location.js';
import { madeCandidate, refuseResultArray, type MadeResult } from './made-array/candidate.js';
import { markMadeResult } from './made-array/lower.js';
import { pushDiag } from './push-diag.js';
import type { CollectedStruct } from '../struct-model.js';
import { parseParams } from './function-signature/parameters.js';
import {
  isExported,
  settleKernelWorkgroup,
  type ScopedConst,
} from './function-signature/workgroup.js';
export { settleInferredEntryResult } from './function-signature/workgroup.js';
export type {
  FunctionNode,
  ScopedConst,
  KernelWorkgroupAttr,
} from './function-signature/workgroup.js';
export { parseParams, hasRefusedIoParam } from './function-signature/parameters.js';

export function parseReturnType(
  typeNode: ts.TypeNode | undefined,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[],
  stage: FuncDecl['stage'] | undefined,
  made?: MadeResult['kind'],
): ShaderType | undefined {
  if (!typeNode) return voidT;
  let ret: ShaderType = voidT;
  if (typeNode.kind !== ts.SyntaxKind.VoidKeyword) {
    const mapped = mapTsTypeToShaderType(typeNode, sourceFile, diagnostics);
    if (refuseAtomicDeclaration(mapped, typeNode, sourceFile, diagnostics, 'a return type'))
      return undefined;
    if (
      refuseResultArray(
        mapped,
        typeNode,
        sourceFile,
        diagnostics,
        (n) => structs.find((c) => c.decl.name === n)?.decl,
        made,
      )
    )
      return undefined;
    if (!mapped) return undefined;
    if (
      stage !== undefined &&
      refuseOptionalAt(
        mapped,
        typeNode,
        "an entry point's result",
        sourceFile,
        diagnostics,
        authorTypeText,
        (n) => structs.find((c) => c.decl.name === n)?.decl,
      )
    )
      return undefined;
    ret = mapped;
  }
  if (stage && ret.kind === 'struct') {
    checkStructBuiltinFields(diagnostics, sourceFile, typeNode, ret.name, structs, stage, 'output');
  }
  return ret;
}

export function parseSignature(
  node: ts.FunctionDeclaration,
  sourceFile: ts.SourceFile,
  reported: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[] = [],
  irName?: string,
  skip?: ReadonlySet<number>,
  consts: readonly ScopedConst[] = [],
  overrides: readonly OverrideDecl[] = [],
): FuncDecl | undefined {
  let diagnostics = reported;
  if (!node.name || !ts.isIdentifier(node.name)) {
    if (
      decoratorsOf(node).length > 0 &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) === true
    )
      return undefined;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'Function declaration must have a name.',
      TS_CODES.FUNCTION_SHAPE,
    );
    return undefined;
  }
  if (!node.body) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Function "${node.name.text}" needs a body (no ambient declarations).`,
      TS_CODES.FUNCTION_SHAPE,
    );
    return undefined;
  }
  const name = irName ?? node.name.text;
  const stageInfo = parseStage(node, sourceFile, diagnostics, consts, overrides);
  if (stageInfo.stageRefused) diagnostics = [];
  const made = madeCandidate(node, stageInfo.stage === undefined && isExported(node));
  const params = parseParams(
    skip === undefined ? node.parameters : node.parameters.filter((_, i) => !skip.has(i)),
    sourceFile,
    diagnostics,
    structs,
    stageInfo.stage,
    {
      fnName: name,
      mayBeKernel: stageInfo.stage === undefined && isExported(node),
      references: stageInfo.stage === undefined && node.typeParameters === undefined,
    },
  );
  if (!params) return undefined;
  const ret = parseReturnType(
    stageInfo.stage === undefined && hasNoWrittenResult(node, sourceFile) ? undefined : node.type,
    sourceFile,
    diagnostics,
    structs,
    stageInfo.stage,
    made?.kind,
  );
  if (!ret) return undefined;
  if (
    stageInfo.stage !== undefined &&
    refuseF64EntryIo(
      ret,
      `The return of entry "${name}"`,
      'varying',
      node.type ?? node,
      sourceFile,
      diagnostics,
    )
  ) {
    return undefined;
  }
  const refusedResult = refuseBareResultAttribute(
    node.type,
    stageInfo.stage,
    name,
    ret,
    sourceFile,
    diagnostics,
  );
  const decl: FuncDecl = { name, params, ret, body: [] };
  if (
    params.some(
      (p) =>
        (p.type.kind === 'array' && p.type.size === undefined) ||
        p.type.kind === 'collection' ||
        (isExported(node) &&
          stageInfo.stage === undefined &&
          p.type.kind === 'storage-texture' &&
          p.type.dim === '2d'),
    )
  )
    (decl as { kernel?: boolean }).kernel = true;
  if (made?.kind === 'kernel' && ret.kind === 'array') markMadeResult(decl, made.decl);
  const optionalOnKernel =
    decl.kernel === true ? node.parameters.find((p) => p.questionToken !== undefined) : undefined;
  if (optionalOnKernel !== undefined && ts.isIdentifier(optionalOnKernel.name)) {
    pushDiag(
      diagnostics,
      sourceFile,
      optionalOnKernel.questionToken!,
      `A kernel function's parameters come from the host, not from a call, so ` +
        `"${optionalOnKernel.name.text}" cannot be optional. Write "${optionalOnKernel.name.text}: T".`,
      TS_CODES.FUNCTION_SHAPE,
    );
    return undefined;
  }
  if (
    decl.kernel === true &&
    refuseOptionalAt(
      ret,
      node.type ?? node,
      "a kernel function's result",
      sourceFile,
      diagnostics,
      authorTypeText,
      (n) => structs.find((c) => c.decl.name === n)?.decl,
      (inner) =>
        `Carry a u32 flag beside the value, "${inner}", in an array the function writes, or ` +
        `return a struct with a "found: u32" field beside it.`,
    )
  )
    return undefined;
  if (stageInfo.kernelWorkgroup !== undefined) {
    const size = settleKernelWorkgroup(
      stageInfo.kernelWorkgroup,
      node,
      sourceFile,
      diagnostics,
      decl.kernel === true,
    );
    if (size !== undefined) kernelWorkgroups.set(decl, size);
  }
  recordParamDefaults(decl, node.parameters);
  (decl as { span?: SourceSpan }).span = spanOf(sourceFile, node);
  (decl as { nameSpan?: SourceSpan }).nameSpan = spanOf(sourceFile, node.name);
  if (stageInfo.stage) (decl as { stage?: FuncDecl['stage'] }).stage = stageInfo.stage;
  const shape = stageInfo.workgroupShape;
  if (shape !== undefined) {
    (decl as { workgroupSize?: number }).workgroupSize = shape[0];
    if (shape[1] !== 1 || shape[2] !== 1)
      (decl as { workgroupShape?: WorkgroupShape }).workgroupShape = shape;
    if (stageInfo.workgroupSizeOverrides !== undefined)
      (
        decl as { workgroupSizeOverrides?: typeof stageInfo.workgroupSizeOverrides }
      ).workgroupSizeOverrides = stageInfo.workgroupSizeOverrides;
  }
  const attrs: string[] = [];
  if (stageInfo.stage === 'vertex') attrs.push('@vertex');
  if (stageInfo.stage === 'fragment') attrs.push('@fragment');
  if (stageInfo.stage === 'compute')
    attrs.push(
      `@compute ${workgroupSizeAttr(shape ?? [64, 1, 1], stageInfo.workgroupSizeExpressions)}`,
    );
  if (attrs.length) (decl as { attrs?: string[] }).attrs = attrs;
  const written = returnBuiltinOf(node.type);
  if (refusedResult) {
    return decl;
  }
  if (stageInfo.stage === 'vertex' && isVertexPosition(ret)) {
    const invariant = written?.name === 'position' && written.invariant ? '@invariant ' : '';
    (decl as { retAttr?: string }).retAttr = `${invariant}@builtin(position)`;
    (decl as { retBuiltin?: string }).retBuiltin = 'position';
  } else if (
    stageInfo.stage === 'fragment' &&
    (written?.name === 'frag_depth' || written?.name === 'sample_mask')
  ) {
    (decl as { retAttr?: string }).retAttr = `@builtin(${written.name})`;
    (decl as { retBuiltin?: string }).retBuiltin = written.name;
  } else if (stageInfo.stage === 'fragment' && (ret.kind === 'scalar' || ret.kind === 'vec')) {
    (decl as { retAttr?: string }).retAttr = returnLocationAttr(
      node.type,
      name,
      ret,
      sourceFile,
      diagnostics,
    );
  }
  if (stageInfo.stage === 'vertex' && node.type !== undefined) {
    refuseVertexWithoutPosition(ret, node, name, sourceFile, diagnostics, structs, written);
  }
  return decl;
}
