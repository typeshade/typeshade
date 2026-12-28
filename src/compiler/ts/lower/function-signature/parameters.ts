import type { ParameterDeclaration, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { FuncDecl, StructDecl } from '../../../../core/ir/nodes.js';
import {
  checkAttributeName,
  checkBuiltinName,
  checkBuiltinStage,
  checkBuiltinType,
  readIoAttributes,
} from '../../builtin-check.js';
import { interpolateAttributeArg } from '../../builtin-check/interpolate.js';
import { checkLocationType } from '../../builtin-check/location-type.js';
import { TS_CODES } from '../../codes.js';
import {
  decidedByBody,
  implicitWidthOf,
  markBodyDecided,
  writesLocationNumber,
} from './body-decided.js';
import { authorTypeText } from '../../context.js';
import { isCodeSignature } from '../../syntax/code-signature.js';
import { optionalDeclaredType, refuseOptionalAt } from '../../optional.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { mapTsTypeToShaderType, withCollections } from '../../type-map.js';
import { attributesOf } from '../../attribute-types.js';
import { refuseF64EntryIo, checkStructBuiltinFields } from './entry-refusals.js';
import { refuseAtomicDeclaration } from '../atomics.js';
import { referenceOf } from '../../object-reference/written.js';
import { refuseRuntimeArraySignature } from '../runtime-array.js';
import { pushDiag } from '../push-diag.js';
import { invariantPositionAttr } from './invariant-position.js';
import type { CollectedStruct } from '../../struct-model.js';
import { refuseDefaultReadingAParameter } from './default-reads-parameter.js';
import * as pattern from './pattern-parameter.js';
import { refuseDefaultAfterPattern } from './pattern-default.js';

export function parseParams(
  parameters: readonly ParameterDeclaration[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[],
  stage: FuncDecl['stage'] | undefined,
  opts: {
    readonly owner?: string;
    readonly forbidSelf?: boolean;
    readonly fnName?: string;
    readonly mayBeKernel?: boolean;
    readonly references?: boolean;
  } = {},
): FuncDecl['params'][number][] | undefined {
  const params: FuncDecl['params'][number][] = [];
  const paramLocations = new Map<number, string>();
  const fnName = opts.fnName ?? opts.owner ?? 'this entry';
  const site = stage ? 'a parameter' : 'a parameter of a function that is not an entry';
  for (const p of parameters) {
    const before = diagnostics.length;
    let unknownAttribute = false;
    for (const d of attributesOf(p))
      if (checkAttributeName(diagnostics, sourceFile, d, site)) unknownAttribute = true;
    const name = pattern.paramNameOf(p, sourceFile);
    const shown = isIdentifier(p.name) ? name : pattern.patternText(p.name, sourceFile);
    const unsupported = pattern.unsupportedPatternSentence(p, sourceFile, stage !== undefined);
    if (unsupported !== undefined) {
      pushDiag(diagnostics, sourceFile, p, unsupported, TS_CODES.FUNCTION_SHAPE);
      return undefined;
    }
    if (p.questionToken) {
      if (stage) {
        pushDiag(
          diagnostics,
          sourceFile,
          p.questionToken,
          `An entry's parameters come from the pipeline, not from a call, so "${shown}" ` +
            `cannot be optional. Write "${shown}: T".`,
          TS_CODES.FUNCTION_SHAPE,
        );
        return undefined;
      }
      if (p.initializer !== undefined) {
        pushDiag(
          diagnostics,
          sourceFile,
          p,
          `"${shown}?: T = d" gives "${shown}" two fillers: a parameter is ` +
            `optional, or has a default, not both (TypeScript's TS1015). Write ` +
            `"${shown}?: T" or "${shown}: T = d".`,
          TS_CODES.FUNCTION_SHAPE,
        );
        return undefined;
      }
    } else if (p.initializer === undefined) {
      const before = parameters.find(
        (q) => q.pos < p.pos && q.questionToken !== undefined && isIdentifier(q.name),
      );
      if (before !== undefined && isIdentifier(before.name)) {
        const either = isIdentifier(p.name) ? `Write "${shown}?: T", or move` : 'Move';
        pushDiag(
          diagnostics,
          sourceFile,
          p,
          `"${shown}" is required and follows the optional parameter ` +
            `"${before.name.text}": a required parameter cannot follow an optional one ` +
            `(TypeScript's TS1016). ${either} it before "${before.name.text}".`,
          TS_CODES.FUNCTION_SHAPE,
        );
        return undefined;
      }
    }
    if (p.dotDotDotToken) {
      pushDiag(
        diagnostics,
        sourceFile,
        p,
        `Rest parameter "${shown}" is not supported.`,
        TS_CODES.FUNCTION_SHAPE,
      );
      return undefined;
    }
    if (p.initializer !== undefined) {
      if (stage) {
        pushDiag(
          diagnostics,
          sourceFile,
          p.initializer,
          `An entry's parameters come from the pipeline, not from a call, so "${shown}" ` +
            `cannot have a default.`,
          TS_CODES.FUNCTION_SHAPE,
        );
        return undefined;
      }
      const written = isCodeSignature(p.parent) ? p.parent.parameters : parameters;
      if (refuseDefaultReadingAParameter(p, written, sourceFile, diagnostics)) return undefined;
    }
    if (opts.forbidSelf && shown === 'self_') {
      pushDiag(
        diagnostics,
        sourceFile,
        p,
        `"${shown}" is a name ${opts.owner ?? 'the method'} gives its object in the ` +
          `emitted function; rename the parameter.`,
        TS_CODES.CLASS_MEMBER,
      );
      return undefined;
    }
    const { implicit, deferred } = implicitWidthOf(p, sourceFile);
    if (p.type === undefined && implicit === undefined) {
      pushDiag(
        diagnostics,
        sourceFile,
        p,
        `Parameter "${shown}" requires a TypeShade type annotation.`,
        TS_CODES.UNKNOWN_TYPE,
      );
      return undefined;
    }
    const referenced = opts.references === true ? referenceOf(p, sourceFile) : undefined;
    const written = p.type ?? p;
    const locationNumber = writesLocationNumber(p);
    const mapped =
      implicit ??
      (opts.mayBeKernel === true && referenced === undefined
        ? withCollections(() => mapTsTypeToShaderType(p.type!, sourceFile, diagnostics))
        : mapTsTypeToShaderType(p.type!, sourceFile, diagnostics));
    const pMapped = locationNumber ? (decidedByBody(p, sourceFile) ?? mapped) : mapped;
    if (refuseAtomicDeclaration(pMapped, written, sourceFile, diagnostics, 'a parameter'))
      return undefined;
    const pType = optionalDeclaredType(
      pMapped,
      p.questionToken,
      `parameter "${shown}?"`,
      sourceFile,
      diagnostics,
      authorTypeText,
    );
    if (!pType) return undefined;
    const typed = p.type?.getText(sourceFile) ?? authorTypeText(pType);
    if (!stage && refuseDefaultAfterPattern(p, parameters, pType, typed, sourceFile, diagnostics))
      return undefined;
    const structOf = (n: string): StructDecl | undefined =>
      structs.find((c) => c.decl.name === n)?.decl;
    if (
      stage !== undefined &&
      refuseOptionalAt(
        pType,
        written ?? p,
        "an entry point's parameter",
        sourceFile,
        diagnostics,
        authorTypeText,
        structOf,
      )
    )
      return undefined;
    if (
      opts.mayBeKernel === true &&
      (pType.kind === 'collection' || (pType.kind === 'array' && pType.size === undefined)) &&
      refuseOptionalAt(
        pType.kind === 'collection' ? pType.value : pType,
        written ?? p,
        "a kernel function's parameter",
        sourceFile,
        diagnostics,
        authorTypeText,
        structOf,
      )
    )
      return undefined;
    const kernelArray =
      opts.mayBeKernel === true && pType.kind === 'array' && pType.size === undefined;
    if (
      !kernelArray &&
      refuseRuntimeArraySignature(
        pType,
        { kind: 'parameter', name: shown },
        written,
        sourceFile,
        diagnostics,
        (n) => structs.find((c) => c.decl.name === n)?.decl,
      )
    )
      return undefined;
    const io = stage ? readIoAttributes(diagnostics, sourceFile, attributesOf(p)) : undefined;
    const interpolateAttr = stage
      ? interpolateAttributeArg(diagnostics, sourceFile, attributesOf(p))
      : undefined;
    if (io?.invalid) return undefined;
    const builtinArg = io?.builtin;
    let builtin: string | undefined;
    if (builtinArg) {
      const validName = checkBuiltinName(
        diagnostics,
        sourceFile,
        builtinArg.argNode,
        builtinArg.name,
      );
      if (validName) {
        builtin = builtinArg.name;
        checkBuiltinType(diagnostics, sourceFile, builtinArg.argNode, builtinArg.name, pType);
        if (stage) {
          checkBuiltinStage(
            diagnostics,
            sourceFile,
            builtinArg.argNode,
            builtinArg.name,
            stage,
            'input',
          );
        }
      }
    }
    if (stage && pType.kind === 'struct') {
      checkStructBuiltinFields(diagnostics, sourceFile, p, pType.name, structs, stage, 'input');
    }
    const location = io?.location;
    if (stage === 'compute' && builtinArg === undefined && location === undefined) {
      if (pType.kind !== 'struct') {
        pushDiag(
          diagnostics,
          sourceFile,
          p,
          `"${shown}" is a user-defined input of a compute entry, which has no user IO: a ` +
            `compute shader reads its work from resources and the builtin<…> invocation ids.`,
          TS_CODES.STRUCT_FIELD_MISSING_ATTR,
        );
      }
    }
    if (
      stage !== undefined &&
      location !== undefined &&
      refuseF64EntryIo(
        pType,
        `Parameter "${shown}"`,
        stage === 'vertex' ? 'attribute' : 'varying',
        p,
        sourceFile,
        diagnostics,
      )
    ) {
      return undefined;
    }
    if (interpolateAttr !== undefined && location === undefined) {
      pushDiag(
        diagnostics,
        sourceFile,
        p,
        `The interpolate option belongs on a location<…> parameter: it says how a VARYING is ` +
          `interpolated, and a builtin<…> carries its own rule.`,
        TS_CODES.ATTRIBUTE_NAME,
      );
    }
    const interpolate =
      interpolateAttr !== undefined && location !== undefined
        ? interpolateAttr.slice('@interpolate('.length, -1)
        : undefined;
    if (location !== undefined) {
      if (stage === 'compute') {
        pushDiag(
          diagnostics,
          sourceFile,
          p,
          `"${shown}" is at a location<…> on a compute entry, which has no user IO: a ` +
            `compute shader reads its work from resources and the builtin<…> invocation ids.`,
          TS_CODES.STRUCT_FIELD_MISSING_ATTR,
        );
      }
      checkLocationType(diagnostics, sourceFile, p, shown, pType, interpolate);
      const prior = paramLocations.get(location);
      if (prior !== undefined) {
        pushDiag(
          diagnostics,
          sourceFile,
          p,
          `"${fnName}" puts "${prior}" and "${shown}" both at location<` +
            `${String(location)}, …>; each slot carries one value.`,
          TS_CODES.STRUCT_FIELD,
        );
      } else paramLocations.set(location, shown);
    }
    const invariantAttr = invariantPositionAttr(p, builtin, sourceFile, diagnostics, before);
    const param: FuncDecl['params'][number] = {
      name,
      type: pType,
      ...(builtin ? { builtin } : {}),
      ...(location !== undefined ? { location } : {}),
      ...(interpolate !== undefined
        ? { interpolate, attr: `@location(${String(location)}) ${interpolateAttr!}` }
        : {}),
      ...(invariantAttr !== undefined ? { attr: invariantAttr } : {}),
      ...(kernelArray || referenced !== undefined ? { mode: 'inout' as const } : {}),
    };
    if (builtin === undefined && location === undefined && (builtinArg || unknownAttribute))
      refusedIoParams.add(param);
    if (deferred || locationNumber) markBodyDecided(param);
    pattern.markPatternParam(param, p);
    params.push(param);
  }
  return params;
}

const refusedIoParams = new WeakSet<FuncDecl['params'][number]>();

export function hasRefusedIoParam(param: FuncDecl['params'][number]): boolean {
  return refusedIoParams.has(param);
}
