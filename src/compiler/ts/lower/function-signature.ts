import { needsBody } from '../host-functions/needs-body.js';
import { originAt, setOrigin } from '../function-values/identity/origin.js';
import { SyntaxKind } from 'typescript/ast';
import type { SourceFile, TypeNode } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { FuncDecl, OverrideDecl, WorkgroupShape } from '../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import { voidT, type ShaderType } from '../../../core/ir/types.js';
import { workgroupSizeAttr } from '../../../core/ir/workgroup.js';
import { kernelWorkgroups } from '../../../core/kernel-workgroup.js';
import { hasNoWrittenResult } from '../abstract-const.js';
import { writtenDecoratorsOf } from '../attribute-types.js';
import { TS_CODES } from '../codes.js';
import { parseStage } from './function-signature/stage.js';
import { refuseBareResultAttribute } from './function-signature/bare-result-refusals.js';
import { authorTypeText } from '../context.js';
import { refuseOptionalAt } from '../optional.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { spanOf } from '../span.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import {
  refuseComputeResult,
  refuseF64EntryIo,
  refuseVertexWithoutPosition,
  isVertexPosition,
  checkStructBuiltinFields,
} from './function-signature/entry-refusals.js';
import { refuseAtomicDeclaration } from './atomics.js';
import { recordParamDefaults } from './param-defaults.js';
import { checkReturnLocation, returnBuiltinOf, returnLocationAttr } from './return-location.js';
import { madeCandidate, refuseResultArray, type MadeResult } from './made-array/candidate.js';
import { markMadeResult } from './made-array/lower.js';
import { refuseKernelTextures } from './kernel-texture-params.js';
import { pushDiag } from './push-diag.js';
import type { CollectedStruct } from '../struct-model.js';
import { parseParams } from './function-signature/parameters.js';
import { bodyForm, patternText } from './function-signature/pattern-parameter.js';
import { settleKernelWorkgroup, type ScopedConst } from './function-signature/workgroup.js';
import {
  declarationSiteOf,
  declaredFunctionName,
  isExportedFunction,
  type DeclaredFunction,
} from './declared-function.js';

export function parseReturnType(
  typeNode: TypeNode | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[],
  stage: FuncDecl['stage'] | undefined,
  made?: MadeResult['kind'],
): ShaderType | undefined {
  if (!typeNode) return voidT;
  let ret: ShaderType = voidT;
  if (typeNode.kind !== SyntaxKind.VoidKeyword) {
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
  node: DeclaredFunction,
  sourceFile: SourceFile,
  reported: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[] = [],
  irName?: string,
  skip?: ReadonlySet<number>,
  consts: readonly ScopedConst[] = [],
  overrides: readonly OverrideDecl[] = [],
): FuncDecl | undefined {
  let diagnostics = reported;
  const declared = declaredFunctionName(node);
  if (!declared || !isIdentifier(declared)) {
    if (
      writtenDecoratorsOf(node).length > 0 &&
      node.modifiers?.some((m) => m.kind === SyntaxKind.DefaultKeyword) === true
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
      needsBody(node, declared.text),
      TS_CODES.FUNCTION_SHAPE,
    );
    return undefined;
  }
  const name = irName ?? declared.text;
  const stageInfo = parseStage(node, sourceFile, diagnostics, consts, overrides);
  if (stageInfo.stageRefused) diagnostics = [];
  const made = madeCandidate(node, stageInfo.stage === undefined && isExportedFunction(node));
  const parameters =
    skip === undefined ? node.parameters : node.parameters.filter((_, i) => !skip.has(i));
  const params = parseParams(parameters, sourceFile, diagnostics, structs, stageInfo.stage, {
    fnName: name,
    mayBeKernel: stageInfo.stage === undefined && isExportedFunction(node),
    references: stageInfo.stage === undefined,
  });
  if (!params) return undefined;
  const beforeResult = diagnostics.length;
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
  if (
    stageInfo.stage === 'compute' &&
    !hasNoWrittenResult(node, sourceFile) &&
    diagnostics.length === beforeResult &&
    refuseComputeResult(ret, name, node.type!, sourceFile, diagnostics)
  )
    return undefined;
  const refusedResult = refuseBareResultAttribute(
    node.type,
    stageInfo.stage,
    name,
    ret,
    sourceFile,
    diagnostics,
  );
  const decl: FuncDecl = { name, params, ret, body: [] };
  setOrigin(decl, originAt(node));
  if (
    params.some(
      (p) =>
        (p.type.kind === 'array' && p.type.size === undefined) ||
        p.type.kind === 'collection' ||
        (isExportedFunction(node) &&
          stageInfo.stage === undefined &&
          p.type.kind === 'storage-texture' &&
          p.type.dim === '2d'),
    )
  )
    (decl as { kernel?: boolean }).kernel = true;
  if (made?.kind === 'kernel' && ret.kind === 'array') markMadeResult(decl, made.decl);
  if (
    decl.kernel === true &&
    isExportedFunction(node) &&
    stageInfo.stage === undefined &&
    refuseKernelTextures(name, params, parameters, sourceFile, diagnostics)
  )
    return undefined;
  const patterned = parameters.find((p) => !isIdentifier(p.name));
  if (decl.kernel === true && patterned !== undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      patterned,
      `A kernel function's parameters come from the host, and a destructured one, ` +
        `"${patternText(patterned.name, sourceFile)}", is not supported yet. ` +
        bodyForm(patterned, sourceFile),
      TS_CODES.FUNCTION_SHAPE,
    );
    return undefined;
  }
  const optionalOnKernel =
    decl.kernel === true ? node.parameters.find((p) => p.questionToken !== undefined) : undefined;
  if (optionalOnKernel !== undefined && isIdentifier(optionalOnKernel.name)) {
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
  recordParamDefaults(decl, parameters);
  (decl as { span?: SourceSpan }).span = spanOf(sourceFile, declarationSiteOf(node));
  (decl as { nameSpan?: SourceSpan }).nameSpan = spanOf(sourceFile, declared);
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
  if (attrs.length) (decl as { attrs?: readonly string[] }).attrs = attrs;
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
  } else if (stageInfo.stage === 'fragment' && !hasNoWrittenResult(node, sourceFile)) {
    checkReturnLocation(node.type ?? declared, name, ret, sourceFile, diagnostics);
  }
  if (
    stageInfo.stage === 'fragment' &&
    decl.retBuiltin === undefined &&
    (ret.kind === 'scalar' || ret.kind === 'vec')
  ) {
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
