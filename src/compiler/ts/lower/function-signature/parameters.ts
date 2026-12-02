import ts from 'typescript';
import type { FuncDecl, StructDecl } from '../../../../core/ir/nodes.js';
import {
  checkAttributeName,
  checkBuiltinName,
  checkBuiltinStage,
  checkBuiltinType,
  checkLocationType,
  interpolateDecoratorArg,
  readIoAttributes,
} from '../../builtin-check.js';
import { TS_CODES } from '../../codes.js';
import { boundTypeArgument } from '../../generics.js';
import {
  implicitParameterName,
  isImplicitParameter,
  openWidthName,
} from '../../implicit-parameters.js';
import { decidedByBody, markBodyDecided, writesLocationNumber } from './body-decided.js';
import { f32T } from '../../../../core/ir/types.js';
import { authorTypeText } from '../../context.js';
import { optionalDeclaredType, refuseOptionalAt } from '../../optional.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { mapTsTypeToShaderType, withCollections } from '../../type-map.js';
import { refuseF64EntryIo, decoratorsOf, checkStructBuiltinFields } from './entry-refusals.js';
import { refuseAtomicDeclaration } from '../atomics.js';
import { functionTypeOf } from '../function-types.js';
import { referenceOf } from '../../object-reference/written.js';
import { refuseRuntimeArraySignature } from '../runtime-array.js';
import { pushDiag } from '../push-diag.js';
import type { CollectedStruct } from '../../struct-model.js';

export function parseParams(
  parameters: readonly ts.ParameterDeclaration[],
  sourceFile: ts.SourceFile,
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
    let unknownAttribute = false;
    for (const d of decoratorsOf(p))
      if (checkAttributeName(diagnostics, sourceFile, d, site)) unknownAttribute = true;
    if (!ts.isIdentifier(p.name)) {
      pushDiag(
        diagnostics,
        sourceFile,
        p,
        'Parameter must be a simple identifier.',
        TS_CODES.FUNCTION_SHAPE,
      );
      return undefined;
    }
    if (p.questionToken) {
      if (stage) {
        pushDiag(
          diagnostics,
          sourceFile,
          p.questionToken,
          `An entry's parameters come from the pipeline, not from a call, so "${p.name.text}" ` +
            `cannot be optional. Write "${p.name.text}: T".`,
          TS_CODES.FUNCTION_SHAPE,
        );
        return undefined;
      }
      if (p.initializer !== undefined) {
        pushDiag(
          diagnostics,
          sourceFile,
          p,
          `"${p.name.text}?: T = d" gives "${p.name.text}" two fillers: a parameter is ` +
            `optional, or has a default, not both (TypeScript's TS1015). Write ` +
            `"${p.name.text}?: T" or "${p.name.text}: T = d".`,
          TS_CODES.FUNCTION_SHAPE,
        );
        return undefined;
      }
    } else if (p.initializer === undefined) {
      const before = parameters.find(
        (q) => q.pos < p.pos && q.questionToken !== undefined && ts.isIdentifier(q.name),
      );
      if (before !== undefined && ts.isIdentifier(before.name)) {
        pushDiag(
          diagnostics,
          sourceFile,
          p,
          `"${p.name.text}" is required and follows the optional parameter ` +
            `"${before.name.text}": a required parameter cannot follow an optional one ` +
            `(TypeScript's TS1016). Write "${p.name.text}?: T", or move it before ` +
            `"${before.name.text}".`,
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
        `Rest parameter "${p.name.text}" is not supported.`,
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
          `An entry's parameters come from the pipeline, not from a call, so "${p.name.text}" ` +
            `cannot have a default.`,
          TS_CODES.FUNCTION_SHAPE,
        );
        return undefined;
      }
      if (refuseDefaultReadingAParameter(p, parameters, sourceFile, diagnostics)) return undefined;
    }
    if (opts.forbidSelf && p.name.text === 'self_') {
      pushDiag(
        diagnostics,
        sourceFile,
        p,
        `"${p.name.text}" is a name ${opts.owner ?? 'the method'} gives its object in the ` +
          `emitted function; rename the parameter.`,
        TS_CODES.CLASS_MEMBER,
      );
      return undefined;
    }
    if (functionTypeOf(p.type) !== undefined) {
      pushDiag(
        diagnostics,
        sourceFile,
        p.type ?? p,
        `"${p.name.text}" takes a function, and ${opts.owner === undefined ? 'this' : `"${opts.owner}"`} ` +
          `is a setter, whose value an assignment gives it: a shader has no function value to ` +
          `assign. Take the function in a method instead (Rule 8.18).`,
        TS_CODES.FUNCTION_SHAPE,
      );
      return undefined;
    }
    const bound = isImplicitParameter(p) ? boundTypeArgument(implicitParameterName(p)) : undefined;
    const open =
      isImplicitParameter(p) &&
      boundTypeArgument(openWidthName(implicitParameterName(p))) !== undefined;
    const implicit = isImplicitParameter(p)
      ? open
        ? (decidedByBody(p, sourceFile) ?? bound)
        : (bound ?? decidedByBody(p, sourceFile) ?? f32T)
      : undefined;
    if (p.type === undefined && implicit === undefined) {
      pushDiag(
        diagnostics,
        sourceFile,
        p,
        `Parameter "${p.name.text}" requires a TypeShade type annotation.`,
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
      `parameter "${p.name.text}?"`,
      sourceFile,
      diagnostics,
      authorTypeText,
    );
    if (!pType) return undefined;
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
        { kind: 'parameter', name: p.name.text },
        written,
        sourceFile,
        diagnostics,
        (n) => structs.find((c) => c.decl.name === n)?.decl,
      )
    )
      return undefined;
    const io = stage ? readIoAttributes(diagnostics, sourceFile, decoratorsOf(p)) : undefined;
    const interpolateAttr = stage
      ? interpolateDecoratorArg(diagnostics, sourceFile, decoratorsOf(p))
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
          `"${p.name.text}" is a user-defined input of a compute entry, which has no user IO: a ` +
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
        `Parameter "${p.name.text}"`,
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
          `"${p.name.text}" is at a location<…> on a compute entry, which has no user IO: a ` +
            `compute shader reads its work from resources and the builtin<…> invocation ids.`,
          TS_CODES.STRUCT_FIELD_MISSING_ATTR,
        );
      }
      checkLocationType(diagnostics, sourceFile, p, p.name.text, pType, interpolate);
      const prior = paramLocations.get(location);
      if (prior !== undefined) {
        pushDiag(
          diagnostics,
          sourceFile,
          p,
          `"${fnName}" puts "${prior}" and "${p.name.text}" both at location<` +
            `${String(location)}, …>; each slot carries one value.`,
          TS_CODES.STRUCT_FIELD,
        );
      } else paramLocations.set(location, p.name.text);
    }
    const param: FuncDecl['params'][number] = {
      name: p.name.text,
      type: pType,
      ...(builtin ? { builtin } : {}),
      ...(location !== undefined ? { location } : {}),
      ...(interpolate !== undefined
        ? { interpolate, attr: `@location(${String(location)}) ${interpolateAttr!}` }
        : {}),
      ...(kernelArray || referenced !== undefined ? { mode: 'inout' as const } : {}),
    };
    if (builtin === undefined && location === undefined && (builtinArg || unknownAttribute))
      refusedIoParams.add(param);
    if ((isImplicitParameter(p) && (bound === undefined || open)) || locationNumber)
      markBodyDecided(param);
    params.push(param);
  }
  return params;
}

const refusedIoParams = new WeakSet<FuncDecl['params'][number]>();

export function hasRefusedIoParam(param: FuncDecl['params'][number]): boolean {
  return refusedIoParams.has(param);
}

function refuseDefaultReadingAParameter(
  p: ts.ParameterDeclaration,
  parameters: readonly ts.ParameterDeclaration[],
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const names = new Set<string>();
  for (const other of parameters) if (ts.isIdentifier(other.name)) names.add(other.name.text);
  let found: { at: ts.Node; what: string } | undefined;
  const walk = (node: ts.Node): void => {
    if (found) return;
    if (node.kind === ts.SyntaxKind.ThisKeyword) {
      found = { at: node, what: 'this' };
      return;
    }
    if (ts.isPropertyAccessExpression(node)) {
      walk(node.expression);
      return;
    }
    if (ts.isPropertyAssignment(node)) {
      walk(node.initializer);
      return;
    }
    if (ts.isIdentifier(node) && names.has(node.text)) {
      found = { at: node, what: node.text };
      return;
    }
    ts.forEachChild(node, walk);
  };
  walk(p.initializer!);
  if (!found) return false;
  const own = found.what === 'this';
  pushDiag(
    diagnostics,
    sourceFile,
    found.at,
    `A default cannot read ${own ? '"this"' : `the parameter "${found.what}"`}: the default is ` +
      `filled in where the function is called, and ${own ? '"this"' : `"${found.what}"`} is an ` +
      `expression there, which would then run a second time. Give "${ts.isIdentifier(p.name) ? p.name.text : 'the parameter'}" a ` +
      `default that stands on its own and compute from ${own ? '"this"' : `"${found.what}"`} in the body.`,
    TS_CODES.FUNCTION_SHAPE,
  );
  return true;
}
