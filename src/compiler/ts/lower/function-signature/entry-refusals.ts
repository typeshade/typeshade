import type ts from 'typescript';
import { structT, type ShaderType } from '../../../../core/ir/types.js';
import { attributeDecoratorsOf } from '../../attribute-types.js';
import { checkBuiltinStage, checkBuiltinType, type BuiltinStage } from '../../builtin-check.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText } from '../../context.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { hasRefusedIoAttribute } from '../../structs/entry-io.js';
import { pushDiag } from '../push-diag.js';
import type { ReturnBuiltin } from '../return-location.js';
import type { CollectedStruct } from '../../struct-model.js';

export type F64IoPlace =
  | 'varying'
  /** A bare vertex `@location` parameter, which is a buffer read. A scalar double's pair
   *  rides the one slot it already has; anything wider needs more than one. */
  | 'attribute'
  /** A `@location` field of an IO struct, which the fp64 pass refuses whichever direction it
   *  faces — its struct rule keys on `f.location !== undefined` alone. */
  | 'io-struct-field';

export function refuseF64EntryIo(
  type: ShaderType,
  what: string,
  place: F64IoPlace,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (!containsF64Type(type)) return false;
  if (place === 'attribute' && type.kind === 'f64') return false;
  const bridge =
    `Narrow it with f32(x), or compute the double in the stage that needs it — a uniform or ` +
    `storage binding carries an f64 and every stage can read one.`;
  const reason =
    place === 'varying'
      ? `an emulated double is a pair of f32 words, and a @location varying interpolates ` +
        `each word on its own, which is not the interpolation of the double`
      : place === 'attribute'
        ? `a vertex attribute is one slot per @location, and only a scalar f64 fits one — ` +
          `this shape needs more`
        : `the fp64 pass carries no emulated double in an entry IO struct, whichever ` +
          `direction it faces` +
          (type.kind === 'f64'
            ? ` — a scalar one rides a bare @location parameter, if that is what you meant`
            : '');
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `${what} carries ${authorTypeText(type)}: ${reason}. ${bridge}`,
    TS_CODES.F64_ENTRY_IO,
  );
  return true;
}

function containsF64Type(t: ShaderType): boolean {
  if (t.kind === 'f64' || t.kind === 'vec64') return true;
  if (t.kind === 'mat') return t.elem === 'f64';
  if (t.kind === 'array') return containsF64Type(t.elem);
  return false;
}

export function isVertexPosition(ret: ShaderType): boolean {
  return typeKey(ret) === 'vec4<f32>';
}

export function refuseVertexWithoutPosition(
  ret: ShaderType,
  node: ts.Node,
  name: string,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[],
  written?: ReturnBuiltin,
): void {
  if (isVertexPosition(ret)) return;
  if (written?.name === 'position' && ret.kind === 'vec' && ret.n === 4) {
    checkBuiltinType(diagnostics, sourceFile, written.nameNode, 'position', ret);
    return;
  }
  if (ret.kind === 'struct') {
    const decl = structs.find((s) => s.decl.name === ret.name);
    if (decl === undefined) return;
    if (decl.decl.fields.some((f) => f.builtin === 'position' || hasRefusedIoAttribute(f))) return;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${name}" is a vertex entry, so what it returns has to carry the position: give ` +
        `"${authorTypeText(ret)}" a field typed builtin<"position">.`,
      TS_CODES.FUNCTION_SHAPE,
    );
    return;
  }
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${name}" is a vertex entry, so it returns the position: a vec4, which is the position ` +
      `on its own, or a struct with a field typed builtin<"position">. ` +
      `${typeKey(ret) === 'void' ? 'It returns nothing' : `It returns ${authorTypeText(ret)}`}.`,
    TS_CODES.FUNCTION_SHAPE,
  );
}

export function decoratorsOf(node: ts.Node): readonly ts.Decorator[] {
  return attributeDecoratorsOf(node);
}

export function checkStructBuiltinFields(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: ts.SourceFile,
  node: ts.Node,
  structName: string,
  structs: readonly CollectedStruct[],
  stage: BuiltinStage,
  direction: 'input' | 'output',
): void {
  const collected = structs.find((s) => s.decl.name === structName);
  if (!collected) return;
  const shown = authorTypeText(structT(structName));
  for (const field of collected.decl.fields) {
    if (hasRefusedIoAttribute(field)) continue;
    if (stage === 'compute' && !field.builtin) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Struct "${shown}" field "${field.name}" is ` +
          `${field.location !== undefined ? 'at a location<…>' : `a user-defined ${direction}`} ` +
          `and "${shown}" is a compute entry ${direction}, which has no user IO: a compute ` +
          `shader reads its work from resources and the builtin<…> invocation ids.`,
        TS_CODES.STRUCT_FIELD_MISSING_ATTR,
      );
      continue;
    }
    if (
      field.location !== undefined &&
      refuseF64EntryIo(
        field.type,
        `Struct "${shown}" field "${field.name}", a ${stage} ${direction},`,
        'io-struct-field',
        node,
        sourceFile,
        diagnostics,
      )
    ) {
      continue;
    }
    if (!field.builtin) continue;
    checkBuiltinStage(diagnostics, sourceFile, node, field.builtin, stage, direction);
  }
}

export function refuseComputeResult(
  ret: ShaderType,
  entry: string,
  anchor: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (typeKey(ret) === 'void') return false;
  pushDiag(
    diagnostics,
    sourceFile,
    anchor,
    `Entry function "${entry}" is a compute entry, and a compute entry returns nothing ` +
      `(WGSL): it returns ${authorTypeText(ret)}. Write the value to a storage binding.`,
    TS_CODES.RETURN_SHAPE,
  );
  return true;
}
