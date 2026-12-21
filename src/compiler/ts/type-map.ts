// Implements: Rule 4.1, Rule 4.8, Rule 6.6 (docs/language-design.md; traced in reqs/).

import { unsupportedTypeSyntax } from './type-map/unsupported-syntax.js';
import { isBrandType, isShapeLiteral, shapeNameOf } from './type-map/shapes.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { settleUnion } from './union/map.js';
import { mapFunctionTypeNode } from './function-values/written-type.js';
import { SyntaxKind } from 'typescript/ast';
import type {
  EntityName,
  Identifier,
  IntersectionTypeNode,
  LiteralTypeNode,
  Node,
  NodeArray,
  NumericLiteral,
  SourceFile,
  Statement,
  StringLiteral,
  TupleTypeNode,
  TypeNode,
  TypeParameterDeclaration,
  TypeReferenceNode,
  UnionTypeNode,
} from 'typescript/ast';
import {
  isArrayTypeNode,
  isClassDeclaration,
  isClassLikeDeclaration,
  isConditionalTypeNode,
  isEnumDeclaration,
  isExpressionWithTypeArguments,
  isFunctionTypeNode,
  isHeritageClause,
  isIdentifier,
  isImportClause,
  isImportSpecifier,
  isInferTypeNode,
  isInterfaceDeclaration,
  isIntersectionTypeNode,
  isLiteralTypeNode,
  isMappedTypeNode,
  isModuleBlock,
  isModuleDeclaration,
  isNamedTupleMember,
  isNewExpression,
  isNumericLiteral,
  isOptionalTypeNode,
  isParenthesizedTypeNode,
  isPrefixUnaryExpression,
  isRestTypeNode,
  isStringLiteral,
  isTupleTypeNode,
  isTypeAliasDeclaration,
  isTypeNode,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import type { NumberLiteralType } from 'typescript/sync';
import { parseSourceFile } from './program/source-file.js';
import { ATTRIBUTE_TYPES, attributeArgumentsOf, builtinNameOf } from './attribute-types.js';
import { type ShaderType } from '../../core/ir/types.js';
import { mapAtomic } from './type-map/atomic.js';
import { WGSL_BUILTIN_TYPES, type FixedTypeBuiltinName } from '../../core/sot.js';
import {
  f32T,
  i32T,
  boolT,
  matT,
  structT,
  arrayT,
  samplerT,
  samplerComparisonT,
  textureDepth2dT,
  textureDepth2dArrayT,
  textureDepthCubeT,
  textureDepthCubeArrayT,
  textureDepthMultisampled2dT,
} from '../../core/ir/types.js';
import { mapStorageTexture } from './type-map/storage-texture.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { makeDiagnostic } from './diagnostic.js';
import { boundTypeArgument } from './generics.js';
import { genericStructName, isGenericClass } from './generic-structs.js';
import { TS_CODES, type TsCode } from './codes.js';
import {
  declaredValueNamesOf,
  namesInScope,
  unknownNameSentence,
  type NameScopes,
} from './unknown-names.js';
import {
  mayBeOptional,
  optionalT,
  optionalInner,
  optionalAbsence,
  type Absence,
  refuseOptionalAt,
} from './optional.js';
import { namespaceClassAround } from './namespaces.js';
import { collectionKeyT, keyTypeT, keysOf, numericDomainT, recordT } from './key-types.js';
import { LIBRARY_TYPE_NAMES } from './type-map/library-type-names.js';
export { LIBRARY_TYPE_NAMES };
export { aliasTargetsOf };
import { isReadonlyArrayOperator } from './type-map/readonly-array.js';
import { memoizedAlias, withAliasMemo } from './type-map/alias-memo.js';
import { aliasTargetsOf } from './type-map/alias-targets.js';
import { writtenName } from './written-context.js';
import { SCALAR_AND_VEC_MAP, authorTypeName } from './type-map/scalar-names.js';
import { isIntegerWritten } from './integer-written.js';
import { refuseArrayLength, writtenLength } from './array-limits/written-length.js';

const MAT_SHAPE: Readonly<Record<string, readonly [2 | 3 | 4, 2 | 3 | 4]>> = Object.fromEntries(
  ([2, 3, 4] as const).flatMap((cols) =>
    ([2, 3, 4] as const).flatMap((rows) =>
      cols === rows
        ? [[`mat${cols}x${rows}`, [cols, rows]] as const, [`mat${cols}`, [cols, rows]] as const]
        : [[`mat${cols}x${rows}`, [cols, rows]] as const],
    ),
  ),
);

const spell = (t: ShaderType): string => authorTypeName(t) ?? typeKey(t);

const HANDLE_MAP: Readonly<Record<string, ShaderType>> = {
  sampler: samplerT,
  sampler_comparison: samplerComparisonT,
  texture_depth_2d: textureDepth2dT,
  texture_depth_2d_array: textureDepth2dArrayT,
  texture_depth_cube: textureDepthCubeT,
  texture_depth_cube_array: textureDepthCubeArrayT,
  texture_depth_multisampled_2d: textureDepthMultisampled2dT,
};

const TEXTURE_DIM: Readonly<
  Record<string, '2d' | '2d-array' | 'cube' | '3d' | '1d' | 'cube-array' | '2d-ms'>
> = {
  texture_2d: '2d',
  texture_2d_array: '2d-array',
  texture_cube: 'cube',
  texture_3d: '3d',
  texture_1d: '1d',
  texture_cube_array: 'cube-array',
  texture_multisampled_2d: '2d-ms',
};

const STORAGE_TEXTURE_DIM: Readonly<Record<string, '2d' | '2d-array'>> = {
  texture_storage_2d: '2d',
  texture_storage_2d_array: '2d-array',
};

export const HANDLE_TYPE_NAMES: ReadonlySet<string> = new Set([
  ...Object.keys(HANDLE_MAP),
  ...Object.keys(TEXTURE_DIM),
  ...Object.keys(STORAGE_TEXTURE_DIM),
]);

export const SUPPORTED_TYPE_NAMES: readonly string[] = [
  ...Object.keys(SCALAR_AND_VEC_MAP),
  ...Object.keys(HANDLE_MAP),
  ...Object.keys(TEXTURE_DIM),
  ...Object.keys(STORAGE_TEXTURE_DIM),
];

export const BUILTIN_TYPE_NAMES: readonly string[] = [
  ...SUPPORTED_TYPE_NAMES,
  'array',
  'uniform',
  'storage',
  'workgroup',
  'atomic',
  'override',
  ...Object.keys(ATTRIBUTE_TYPES),
];

function enumNamesOf(sourceFile: SourceFile): ReadonlySet<string> {
  const cached = ENUM_CACHE.get(sourceFile);
  if (cached) return cached;
  const out = new Set<string>();
  for (const stmt of sourceFile.statements) {
    if (isEnumDeclaration(stmt)) out.add(stmt.name.text);
  }
  ENUM_CACHE.set(sourceFile, out);
  return out;
}

const ENUM_CACHE = new WeakMap<SourceFile, ReadonlySet<string>>();

export function declaredTypeNamesOf(sourceFile: SourceFile): ReadonlySet<string> {
  const cached = DECLARED_TYPES.get(sourceFile);
  if (cached) return cached;
  const out = new Set<string>();
  const walk = (n: Node): void => {
    if (
      (isClassDeclaration(n) ||
        isInterfaceDeclaration(n) ||
        isTypeAliasDeclaration(n) ||
        isEnumDeclaration(n) ||
        isModuleDeclaration(n) ||
        isImportSpecifier(n) ||
        isImportClause(n)) &&
      n.name !== undefined &&
      isIdentifier(n.name)
    ) {
      out.add(n.name.text);
    }
    n.forEachChild(walk);
  };
  walk(sourceFile);
  DECLARED_TYPES.set(sourceFile, out);
  return out;
}

const DECLARED_TYPES = new WeakMap<SourceFile, ReadonlySet<string>>();

const LIBRARY_TYPE_REMEDY: Readonly<Record<string, string>> = {
  Number: 'Write f32, i32 or u32.',
  Boolean: 'Write bool.',
  Array: 'Write array<T, N>.',
};

const libraryTypeMessage = (name: string): string => {
  const remedy = LIBRARY_TYPE_REMEDY[name];
  const mistake = `"${name}" is not a shader type: the library declares it for TypeScript's own use.`;
  return remedy === undefined ? mistake : `${mistake} ${remedy}`;
};

const LIBRARY_CALL_REMEDY: Readonly<Record<string, string>> = {
  Number: 'Write f32(x), i32(x) or u32(x).',
  Boolean: 'Write bool(x).',
};

const LIBRARY_OBJECTS: Readonly<Record<string, string>> = {
  Math: 'Math.sin(x)',
  console: 'console.log(x)',
};

export function libraryNameSentence(
  name: string,
  as: 'value' | 'callee' | 'class',
): string | undefined {
  if (LIBRARY_TYPE_NAMES.has(name)) {
    const mistake = `"${name}" is a type, not a value: the library declares it for TypeScript's own use.`;
    const remedy = as === 'callee' ? LIBRARY_CALL_REMEDY[name] : undefined;
    return remedy === undefined ? mistake : `${mistake} ${remedy}`;
  }
  const what = as === 'value' ? 'value' : as === 'callee' ? 'function' : 'class';
  const call = LIBRARY_OBJECTS[name];
  if (call !== undefined) {
    return `"${name}" is an object of functions, not a ${what}. Call one of them, ${call}.`;
  }
  if (name === 'Symbol') {
    return `"Symbol" is no ${what} a shader has: the library declares it for TypeScript's own use.`;
  }
  return undefined;
}

function isTypeParameterAround(node: Node, name: string): boolean {
  const infers = (n: Node): boolean =>
    (isInferTypeNode(n) && n.typeParameter.name.text === name) || (n.forEachChild(infers) ?? false);
  for (let at: Node | undefined = node.parent; at !== undefined; at = at.parent) {
    const params = (at as { typeParameters?: NodeArray<TypeParameterDeclaration> }).typeParameters;
    if (params?.some((p) => p.name.text === name)) return true;
    if (isMappedTypeNode(at) && at.typeParameter.name.text === name) return true;
    if (isConditionalTypeNode(at) && infers(at.extendsType)) return true;
  }
  return false;
}

export function fileDeclaresType(node: Node, name: string, sourceFile: SourceFile): boolean {
  return declaredTypeNamesOf(sourceFile).has(name) || isTypeParameterAround(node, name);
}

const GENERIC_TYPE_NAMES: ReadonlySet<string> = new Set([
  'array',
  'atomic',
  'ptr',
  'uniform',
  'storage',
  'workgroup',
  'override',
  ...Object.keys(ATTRIBUTE_TYPES),
]);

export const isLibraryTypeName = (name: string): boolean =>
  LIBRARY_TYPE_NAMES.has(name) ||
  SUPPORTED_TYPE_NAMES.includes(name) ||
  GENERIC_TYPE_NAMES.has(name) ||
  lookupTypeName(name) !== undefined;

export const unknownTypeSentence = (name: string, declared: NameScopes): string =>
  unknownNameSentence(
    `Unknown type "${name}".`,
    name,
    [...declared, BUILTIN_TYPE_NAMES],
    /^[A-Z]/.test(name)
      ? 'Declare it in this file, or import it from another shader module.'
      : `Supported names: ${SUPPORTED_TYPE_NAMES.join(', ')}.`,
  );

const MAPS_ITS_ARGUMENT: ReadonlySet<string> = new Set([
  'array',
  'uniform',
  'storage',
  'workgroup',
  'override',
]);

function mappedWhereWritten(generic: TypeReferenceNode, sourceFile: SourceFile): boolean {
  for (let at: Node = generic; ; at = at.parent) {
    const outer = at.parent;
    if (isNewExpression(outer)) return false;
    if (!isTypeReferenceNode(outer)) return true;
    const name = typeNameOf(outer) ?? dottedTypeName(outer.typeName);
    if (isGenericClass(name, sourceFile)) return false;
    if (name === undefined || !MAPS_ITS_ARGUMENT.has(name)) return true;
    if (fileDeclaresType(outer, name, sourceFile)) return true;
  }
}

function namesNoType(node: Node, name: string, sourceFile: SourceFile): boolean {
  return (
    !isLibraryTypeName(name) &&
    boundTypeArgument(name) === undefined &&
    !fileDeclaresType(node, name, sourceFile)
  );
}

function saidByOuterGeneric(node: Node, sourceFile: SourceFile): boolean {
  const outer = node.parent;
  return (
    isTypeReferenceNode(outer) &&
    isIdentifier(outer.typeName) &&
    isLibraryTypeName(outer.typeName.text) &&
    !MAPS_ITS_ARGUMENT.has(outer.typeName.text) &&
    !fileDeclaresType(outer, outer.typeName.text, sourceFile) &&
    mappedWhereWritten(outer, sourceFile)
  );
}

export function undeclaredTypeName(node: Node, sourceFile: SourceFile): Identifier | undefined {
  let id: Node;
  let isClassBase = false;
  if (isTypeReferenceNode(node)) {
    if (
      isTypeReferenceNode(node.parent) &&
      isIdentifier(node.parent.typeName) &&
      node.parent.typeName.text === 'array' &&
      node.parent.typeArguments?.[1] === node
    ) {
      return undefined;
    }
    id = node.typeName;
  } else if (isExpressionWithTypeArguments(node) && isHeritageClause(node.parent)) {
    id = node.expression;
    isClassBase =
      node.parent.token === SyntaxKind.ExtendsKeyword && isClassLikeDeclaration(node.parent.parent);
  } else {
    return undefined;
  }
  if (!isIdentifier(id) || (node.typeArguments?.length ?? 0) > 0) return undefined;
  if (saidByOuterGeneric(node, sourceFile)) return undefined;
  const name = id.text;
  if (
    name === 'const' ||
    name === RETIRED_VAR_WRAPPER ||
    (isClassBase && declaredValueNamesOf(sourceFile).has(name))
  ) {
    return undefined;
  }
  return namesNoType(node, name, sourceFile) ? id : undefined;
}

export function undeclaredGenericBase(
  node: TypeReferenceNode,
  sourceFile: SourceFile,
): Identifier | undefined {
  const id = node.typeName;
  if (!isIdentifier(id) || (node.typeArguments?.length ?? 0) === 0) return undefined;
  if (saidByOuterGeneric(node, sourceFile)) return undefined;
  return namesNoType(node, id.text, sourceFile) ? id : undefined;
}

export const writesUndeclaredType = (node: Node, sourceFile: SourceFile): boolean =>
  undeclaredTypeName(node, sourceFile) !== undefined ||
  (node.forEachChild((child) => writesUndeclaredType(child, sourceFile) || undefined) ?? false);

export const RETIRED_VAR_WRAPPER = 'perInvocation';

export const retiredWrapperMessage = (fix: string): string =>
  `${RETIRED_VAR_WRAPPER}<T> was removed: a top-level let is already the per-invocation ` +
  `variable. ${fix}`;

const REFUSED_TYPES = new WeakMap<SourceFile, Set<string>>();

export function setRefusedGenerics(sourceFile: SourceFile, names: ReadonlySet<string>): void {
  REFUSED_TYPES.set(sourceFile, new Set(names));
}

export function refuseTypeName(sourceFile: SourceFile, name: string): void {
  const names = REFUSED_TYPES.get(sourceFile) ?? new Set<string>();
  names.add(name);
  REFUSED_TYPES.set(sourceFile, names);
}

export function writesRefusedType(typeNode: Node, sourceFile: SourceFile): boolean {
  const refused = REFUSED_TYPES.get(sourceFile);
  if (refused === undefined || refused.size === 0) return false;
  const aliases = aliasTargetsOf(sourceFile);
  const followed = new Set<string>();
  const walk = (node: Node): boolean => {
    if (isTypeReferenceNode(node) && isIdentifier(node.typeName)) {
      const name = node.typeName.text;
      if (refused.has(name)) return true;
      const target = aliases.get(name);
      if (target !== undefined && !followed.has(name)) {
        followed.add(name);
        if (walk(target)) return true;
      }
    }
    return node.forEachChild((child) => (walk(child) ? true : undefined)) === true;
  };
  return walk(typeNode);
}

export function mapTsTypeToShaderType(
  typeNode: TypeNode | undefined,
  sourceFile: SourceFile,
  diagnostics?: TsCompilerDiagnostic[],
  sizeOverrides?: ReadonlyMap<
    string,
    { readonly type: ShaderType; readonly default: number | boolean }
  >,
): ShaderType | undefined {
  return withAliasMemo(sizeOverrides === undefined, () =>
    mapType(typeNode, sourceFile, diagnostics, undefined, sizeOverrides),
  );
}

function mapType(
  typeNode: TypeNode | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  resolving: ReadonlySet<string> | undefined,
  sizeOverrides?: ReadonlyMap<
    string,
    { readonly type: ShaderType; readonly default: number | boolean }
  >,
): ShaderType | undefined {
  if (typeNode === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      typeNode,
      'Missing type annotation. "use typeshade" parameters and returns require an explicit type.',
    );
    return undefined;
  }

  if (isArrayTypeNode(typeNode)) {
    return unsizedArray(typeNode.elementType, sourceFile, diagnostics, resolving, sizeOverrides);
  }
  if (isReadonlyArrayOperator(typeNode)) {
    return unsizedArray(
      typeNode.type.elementType,
      sourceFile,
      diagnostics,
      resolving,
      sizeOverrides,
    );
  }

  if (isTypeReferenceNode(typeNode)) {
    const name = typeNameOf(typeNode);
    if (name !== undefined) {
      const bound = boundTypeArgument(name);
      if (bound !== undefined) return bound;
    }
    if (name !== undefined && HANDLE_MAP[name]) {
      if (typeNode.typeArguments && typeNode.typeArguments.length > 0) {
        pushDiag(diagnostics, sourceFile, typeNode, `${name} takes no type argument.`);
        return undefined;
      }
      return HANDLE_MAP[name];
    }
    const generic = name ?? dottedTypeName(typeNode.typeName);
    if (generic !== undefined && isGenericClass(generic, sourceFile)) {
      const instance = genericStructName(generic, typeNode.typeArguments, sourceFile);
      if (instance !== undefined) return structT(instance);
      if (typeNode.typeArguments?.some((a) => writesUndeclaredType(a, sourceFile))) {
        return undefined;
      }
      return structT(generic);
    }
    if (name !== undefined && REFUSED_TYPES.get(sourceFile)?.has(name) === true) {
      return undefined;
    }
    if (typeNode.typeArguments && typeNode.typeArguments.length > 0) {
      return mapGeneric(name, typeNode, sourceFile, diagnostics, resolving, sizeOverrides);
    }
    if (name === undefined) {
      const dotted = dottedTypeName(typeNode.typeName);
      if (dotted !== undefined && namespaceStructsOf(sourceFile).flattened.has(dotted)) {
        return structT(dotted);
      }
      if (dotted !== undefined && namespaceStructsOf(sourceFile).types.has(dotted)) {
        return undefined;
      }
      pushDiag(
        diagnostics,
        sourceFile,
        typeNode,
        dotted === undefined
          ? `Unsupported type reference.`
          : unknownNameSentence(
              `"${typeNode.getText(sourceFile)}" names no struct this file declares.`,
              dotted.split('_').join('.'),
              [[...namespaceStructsOf(sourceFile).flattened].map((f) => f.split('_').join('.'))],
            ),
      );
      return undefined;
    }
    const mapped = SCALAR_AND_VEC_MAP[name];
    if (mapped !== undefined) return mapped;
    const around = namespaceClassAround(typeNode, name);
    if (around !== undefined) return structT(around);
    if (enumNamesOf(sourceFile).has(name))
      return numericDomainT(i32T, () => numericRecordValues(typeNode, sourceFile));
    const alias = aliasTargetsOf(sourceFile).get(name);
    if (alias !== undefined) {
      if (resolving?.has(name)) {
        const chain = [...resolving.values()];
        const cycle = [...chain.slice(chain.indexOf(name)), name].join(' -> ');
        pushDiag(
          diagnostics,
          sourceFile,
          typeNode,
          `Type alias "${name}" is defined in terms of itself (${cycle}), so it names no type.`,
        );
        return undefined;
      }
      return memoizedAlias(`${name}\u0000${String(collectionsHere)}`, diagnostics, (into) =>
        mapType(alias, sourceFile, into, new Set([...(resolving ?? []), name]), sizeOverrides),
      );
    }
    const ns = namespaceStructsOf(sourceFile);
    if (!ns.topLevel.has(name)) {
      const candidates = ns.short.get(name);
      if (candidates !== undefined && candidates.length === 1) return structT(candidates[0]!);
      if (candidates !== undefined && candidates.length > 1) {
        pushDiag(
          diagnostics,
          sourceFile,
          typeNode,
          `"${name}" is declared in ${candidates.length} namespaces (${candidates
            .map((c) => `"${c.split('_').join('.')}"`)
            .join(', ')}). Write the one you mean.`,
        );
        return undefined;
      }
    }
    const declared = namesInScope(typeNode, 'type');
    if (declared.some((group) => group.includes(name))) return structT(name);
    if (LIBRARY_TYPE_NAMES.has(name)) {
      pushDiag(diagnostics, sourceFile, typeNode.typeName, libraryTypeMessage(name));
      return undefined;
    }
    pushDiag(diagnostics, sourceFile, typeNode.typeName, unknownTypeSentence(name, declared));
    return undefined;
  }

  if (isTupleTypeNode(typeNode))
    return mapTuple(typeNode, sourceFile, diagnostics, resolving, sizeOverrides);

  if (isStringLiteralType(typeNode)) return keyTypeT([stringLiteralText(typeNode)]);

  if (isUnionTypeNode(typeNode))
    return mapUnion(typeNode, sourceFile, diagnostics, resolving, sizeOverrides);

  if (isIntersectionTypeNode(typeNode)) {
    return mapIntersection(typeNode, sourceFile, diagnostics, resolving, sizeOverrides);
  }

  if (typeNode.kind === SyntaxKind.BooleanKeyword) return boolT;
  if (typeNode.kind === SyntaxKind.NumberKeyword) return f32T;

  if (isKeywordTypeSyntax(typeNode)) {
    const text = typeNode.getText(sourceFile);
    pushDiag(
      diagnostics,
      sourceFile,
      typeNode,
      KEYWORD_ADVICE[typeNode.kind] ?? `Keyword type "${text}" is not a TypeShade type.`,
    );
    return undefined;
  }
  if (isNull(typeNode)) {
    pushDiag(diagnostics, sourceFile, typeNode, KEYWORD_ADVICE[SyntaxKind.NullKeyword]!);
    return undefined;
  }

  if (isShapeLiteral(typeNode)) return structT(shapeNameOf(typeNode, sourceFile));

  if (isFunctionTypeNode(typeNode)) {
    return mapFunctionTypeNode(typeNode, sourceFile, diagnostics, (t) =>
      mapType(t, sourceFile, diagnostics, resolving, sizeOverrides),
    );
  }

  pushDiag(diagnostics, sourceFile, typeNode, unsupportedTypeSyntax(typeNode, sourceFile));
  return undefined;
}

const KEYWORD_ADVICE: Readonly<Partial<Record<SyntaxKind, string>>> = {
  [SyntaxKind.StringKeyword]:
    'A string has no GPU representation: there is nothing for it to be at run time. Text that ' +
    'picks between cases is a key type, a union of string literals such as "a" | "b", whose ' +
    'values the GPU holds as ids.',
  [SyntaxKind.SymbolKeyword]:
    'A symbol is a JS runtime value, and the GPU has no such type. A symbol used only as a ' +
    'brand key is erased, so "f32 & { readonly [k]: \'m\' }" is an f32; a symbol held as a ' +
    'value is not.',
  [SyntaxKind.NullKeyword]:
    'null alone is an absent value and no payload type. Write "T | null" for a value that may be absent: ' +
    'the compiler carries whether the value is there (Rule 7.10).',
  [SyntaxKind.UndefinedKeyword]:
    'undefined alone is the absent value and no type. Write "T | undefined" for a value that ' +
    'may be absent: the compiler carries whether the value is there (Rule 7.10).',
};

function literalBase(node: TypeNode): ShaderType | undefined {
  if (!isLiteralTypeNode(node)) return undefined;
  const lit = node.literal;
  if (lit.kind === SyntaxKind.TrueKeyword || lit.kind === SyntaxKind.FalseKeyword) {
    return boolT;
  }
  if (isNumericLiteral(lit)) return numericBase(lit);
  if (isPrefixUnaryExpression(lit) && isNumericLiteral(lit.operand)) {
    return numericBase(lit.operand);
  }
  return undefined;
}

const numericBase = (lit: NumericLiteral): ShaderType => (isIntegerWritten(lit) ? i32T : f32T);

const isNull = (node: TypeNode): boolean =>
  node.kind === SyntaxKind.NullKeyword ||
  (isLiteralTypeNode(node) && node.literal.kind === SyntaxKind.NullKeyword);

const isStringLiteralType = (node: TypeNode): boolean =>
  isLiteralTypeNode(node) && isStringLiteral(node.literal);

const stringLiteralText = (node: TypeNode): string =>
  ((node as LiteralTypeNode).literal as StringLiteral).text;

function mapUnion(
  typeNode: UnionTypeNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  resolving: ReadonlySet<string> | undefined,
  sizeOverrides?: ReadonlyMap<
    string,
    { readonly type: ShaderType; readonly default: number | boolean }
  >,
): ShaderType | undefined {
  if (typeNode.types.every(isStringLiteralType)) {
    return keyTypeT(typeNode.types.map(stringLiteralText));
  }
  const text = typeNode.getText(sourceFile);
  const members = typeNode.types.filter(
    (m) => !isNull(m) && m.kind !== SyntaxKind.UndefinedKeyword,
  );
  let absence =
    (typeNode.types.some(isNull) ? 2 : 0) |
    (typeNode.types.some((m) => m.kind === SyntaxKind.UndefinedKeyword) ? 1 : 0);
  const mapped = members.map((m) => {
    const t = literalBase(m) ?? mapType(m, sourceFile, undefined, resolving, sizeOverrides);
    if (t === undefined) return undefined;
    absence |= optionalAbsence(t) ?? 0;
    return optionalInner(t) ?? t;
  });
  const optional = absence !== 0;
  const first = mapped[0];
  if (
    first !== undefined &&
    mapped.every((t) => t !== undefined && typeKey(t) === typeKey(first))
  ) {
    const one =
      typeKey(first) === 'i32' && !optional
        ? numericDomainT(first, () => numericRecordValues(typeNode, sourceFile))
        : first;
    if (!optional) return one;
    if (mayBeOptional(one)) return optionalT(one, absence as Absence);
    pushDiag(
      diagnostics,
      sourceFile,
      typeNode,
      `"${text}" would hold a ${authorTypeName(one) ?? members[0]!.getText(sourceFile)} and a flag saying ` +
        `whether it is there, and an optional holds what a function-scope struct field may: a ` +
        `scalar, a vector, a matrix, an array with a size or a struct.`,
    );
    return undefined;
  }
  if (optional && members.length === 1) {
    mapType(members[0]!, sourceFile, diagnostics, resolving, sizeOverrides);
    return undefined;
  }
  const settled = settleUnion(typeNode, mapped, absence, members.length, sourceFile, diagnostics);
  if (settled !== 'refuse') return settled;
  const a = members[0]?.getText(sourceFile) ?? '?';
  const b = members.find((t) => t.getText(sourceFile) !== a)?.getText(sourceFile) ?? '?';
  pushDiag(
    diagnostics,
    sourceFile,
    typeNode,
    `A union is more than one type and a GPU value has exactly one, so "${text}" would have ` +
      `to be ${a} in one place and ${b} in another. Write one function per type.`,
  );
  return undefined;
}

function mapTuple(
  typeNode: TupleTypeNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  resolving: ReadonlySet<string> | undefined,
  sizeOverrides?: ReadonlyMap<
    string,
    { readonly type: ShaderType; readonly default: number | boolean }
  >,
): ShaderType | undefined {
  const text = typeNode.getText(sourceFile);
  const elements = typeNode.elements;
  if (elements.length === 0) {
    pushDiag(diagnostics, sourceFile, typeNode, `"${text}" holds nothing, so it names no type.`);
    return undefined;
  }
  const loose = elements.find(
    (e) =>
      isRestTypeNode(e) ||
      isOptionalTypeNode(e) ||
      (isNamedTupleMember(e) && (e.dotDotDotToken ?? e.questionToken) !== undefined),
  );
  if (loose !== undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      loose,
      `"${text}" does not fix its length, and every array on the GPU outside storage has a ` +
        `length known at compile time. Write the elements out, or declare array<T, N>.`,
    );
    return undefined;
  }
  const parts = elements.map((e) => (isNamedTupleMember(e) ? e.type : e));
  const mapped = parts.map((p) => mapType(p, sourceFile, undefined, resolving, sizeOverrides));
  const bad = mapped.findIndex((t) => t === undefined);
  if (bad >= 0) return mapType(parts[bad], sourceFile, diagnostics, resolving, sizeOverrides);
  const head = mapped[0];
  if (head === undefined) return undefined;
  const odd = mapped.findIndex((t) => t !== undefined && typeKey(t) !== typeKey(head));
  if (odd > 0) {
    pushDiag(
      diagnostics,
      sourceFile,
      typeNode,
      `"${text}" holds a ${parts[0]?.getText(sourceFile) ?? '?'} and a ` +
        `${parts[odd]?.getText(sourceFile) ?? '?'}. A list of one type is array<T, N>; a list ` +
        `of several is a struct, so declare one with a field per element and return that.`,
    );
    return undefined;
  }
  return arrayT(head, elements.length);
}

function mapIntersection(
  typeNode: IntersectionTypeNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  resolving: ReadonlySet<string> | undefined,
  sizeOverrides?: ReadonlyMap<
    string,
    { readonly type: ShaderType; readonly default: number | boolean }
  >,
): ShaderType | undefined {
  const carriers = typeNode.types.filter((t) => !isBrandType(t));
  if (carriers.length === 1)
    return mapType(carriers[0], sourceFile, diagnostics, resolving, sizeOverrides);
  const text = typeNode.getText(sourceFile);
  if (carriers.length === 0) {
    pushDiag(
      diagnostics,
      sourceFile,
      typeNode,
      `"${text}" is brands alone. A brand says which values a type accepts; it carries no ` +
        `data, so something has to carry the value. Intersect it with f32, vec3 or a struct.`,
    );
    return undefined;
  }
  pushDiag(
    diagnostics,
    sourceFile,
    typeNode,
    `An intersection is one value in every one of its types at once, and ` +
      `${carriers[0]?.getText(sourceFile) ?? '?'} and ` +
      `${carriers[1]?.getText(sourceFile) ?? '?'} have different layouts, so no GPU value is ` +
      `both. Only a brand is erased: a property under a "unique symbol" key, or one typed as ` +
      `a string literal.`,
  );
  return undefined;
}

function unsizedArray(
  written: TypeNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  resolving: ReadonlySet<string> | undefined,
  sizeOverrides: Parameters<typeof mapType>[4],
): ShaderType | undefined {
  let elemNode = written;
  while (isParenthesizedTypeNode(elemNode)) elemNode = elemNode.type;
  const elem = withoutCollections(() =>
    mapType(elemNode, sourceFile, diagnostics, resolving, sizeOverrides),
  );
  return elem === undefined ? undefined : arrayT(elem, undefined);
}

function mapGeneric(
  name: string | undefined,
  typeNode: TypeReferenceNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  resolving: ReadonlySet<string> | undefined,
  sizeOverrides?: ReadonlyMap<
    string,
    { readonly type: ShaderType; readonly default: number | boolean }
  >,
): ShaderType | undefined {
  const args = typeNode.typeArguments ?? [];
  if ((name === 'Array' || name === 'ReadonlyArray') && args.length === 1) {
    return unsizedArray(args[0]!, sourceFile, diagnostics, resolving, sizeOverrides);
  }
  if (name === 'Array' || name === 'ReadonlyArray') {
    pushDiag(
      diagnostics,
      sourceFile,
      typeNode,
      `${name}<T> takes one type argument, the element. A list with a size is array<T, N>.`,
    );
    return undefined;
  }
  if (name === 'Map' || name === 'Set')
    return mapCollection(name, typeNode, sourceFile, diagnostics, resolving);
  if (name === 'Record' && !namesInScope(typeNode, 'type').some((g) => g.includes(name)))
    return mapRecord(typeNode, sourceFile, diagnostics, resolving, sizeOverrides);
  if (name === 'array') {
    const elem = withoutCollections(() =>
      mapType(args[0], sourceFile, diagnostics, resolving, sizeOverrides),
    );
    const nNode = args[1];
    const n = writtenLength(nNode);
    if (refuseArrayLength(n, elem, nNode, typeNode, sourceFile, diagnostics)) return undefined;
    if (nNode !== undefined && isTypeReferenceNode(nNode) && isIdentifier(nNode.typeName)) {
      const sizeName = nNode.typeName.text;
      const size = sizeOverrides?.get(sizeName);
      if (
        size === undefined ||
        size.type.kind !== 'scalar' ||
        (size.type.scalar !== 'u32' && size.type.scalar !== 'i32') ||
        typeof size.default !== 'number' ||
        !Number.isInteger(size.default) ||
        size.default < 1
      ) {
        pushDiag(
          diagnostics,
          sourceFile,
          nNode,
          `The outer size of a workgroup array must name an integer override with a positive ` +
            `default; "${writtenName(nNode.typeName)}" does not.`,
        );
        return undefined;
      }
      if (elem) return { kind: 'array', elem, size: size.default, sizeOverride: sizeName };
      return undefined;
    }
    if (elem === undefined) return undefined;
    return arrayT(elem, n);
  }
  if (name === 'uniform' || name === 'storage') {
    return mapType(args[0], sourceFile, diagnostics, resolving, sizeOverrides);
  }
  if (name !== undefined && Object.hasOwn(ATTRIBUTE_TYPES, name)) {
    const value = attributeArgumentsOf(typeNode).value;
    if (value !== undefined)
      return mapType(value, sourceFile, diagnostics, resolving, sizeOverrides);
    const id = name === 'builtin' ? builtinNameOf(typeNode) : undefined;
    if (id !== undefined) {
      return Object.hasOwn(WGSL_BUILTIN_TYPES, id)
        ? (WGSL_BUILTIN_TYPES[id as FixedTypeBuiltinName] as ShaderType)
        : undefined;
    }
  }
  if (name === 'workgroup') {
    pushDiag(
      diagnostics,
      sourceFile,
      typeNode,
      'workgroup<T> declares a module variable and belongs at the top of the file: let name: workgroup<T>.',
    );
    return undefined;
  }
  if (name === RETIRED_VAR_WRAPPER) {
    pushDiag(
      diagnostics,
      sourceFile,
      typeNode,
      retiredWrapperMessage('Drop the wrapper and write let name: T.'),
      TS_CODES.MODULE_VAR,
    );
    return undefined;
  }
  if (name === 'atomic') return mapAtomic(typeNode, args[0], sourceFile, diagnostics);
  if (name === 'vec2' || name === 'vec3' || name === 'vec4') {
    const n = Number(name.slice(3)) as 2 | 3 | 4;
    const elemName = typeNameOfArg(args[0]);
    if (elemName === 'f64') return { kind: 'vec64', n };
    if (elemName === 'f32' || elemName === 'i32' || elemName === 'u32') {
      return { kind: 'vec', n, elem: elemName };
    }
    pushDiag(diagnostics, sourceFile, typeNode, `${name}<T> T must be f32, i32, u32, or f64.`);
    return undefined;
  }
  if (name !== undefined && TEXTURE_DIM[name]) {
    const dim = TEXTURE_DIM[name]!;
    const elemName = args[0] === undefined ? 'f32' : typeNameOfArg(args[0]);
    if (elemName !== 'f32' && elemName !== 'i32' && elemName !== 'u32') {
      pushDiag(diagnostics, sourceFile, typeNode, `${name}<T> T must be f32, i32, or u32.`);
      return undefined;
    }
    return { kind: 'texture', dim, elem: elemName };
  }
  if (name !== undefined && STORAGE_TEXTURE_DIM[name]) {
    return mapStorageTexture(
      name,
      STORAGE_TEXTURE_DIM[name]!,
      args,
      typeNode,
      sourceFile,
      diagnostics,
    );
  }
  const matShape = name === undefined ? undefined : MAT_SHAPE[name];
  if (matShape !== undefined) {
    const [cols, rows] = matShape;
    const elemName = typeNameOfArg(args[0]);
    if (elemName === 'u32' || elemName === 'i32' || elemName === 'bool') {
      pushDiag(
        diagnostics,
        sourceFile,
        typeNode,
        `${name} is floating-point only (${name}<f32>). WGSL gives matCxR<T> only f32, f16 ` +
          `and AbstractFloat (wgsl.txt:4621), and GLSL ES 3.00 has no integer matrix either.`,
      );
      return undefined;
    }
    if (elemName === 'f64') {
      if (cols !== rows) {
        pushDiag(
          diagnostics,
          sourceFile,
          typeNode,
          `${name}<f64> has no emulated-double form: the fp64 pass carries a square matrix ` +
            `of doubles only (mat2, mat3, mat4). Declare it ${name} and narrow, or use a ` +
            `square shape.`,
          TS_CODES.MAT_UNSUPPORTED,
        );
        return undefined;
      }
      return matT(cols, rows, 'f64');
    }
    if (elemName === 'f32' || elemName === undefined) return matT(cols, rows);
    pushDiag(diagnostics, sourceFile, typeNode, `${name}<T> T must be f32 or f64.`);
    return undefined;
  }
  const base = undeclaredGenericBase(typeNode, sourceFile);
  if (base !== undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      base,
      unknownTypeSentence(base.text, namesInScope(typeNode, 'type')),
    );
    return undefined;
  }
  pushDiag(
    diagnostics,
    sourceFile,
    typeNode,
    `Type arguments are not supported yet (got "${
      isIdentifier(typeNode.typeName) ? writtenName(typeNode.typeName) : name
    }<...>").`,
  );
  return undefined;
}

function typeNameOf(node: TypeReferenceNode): string | undefined {
  const name = node.typeName;
  if (isIdentifier(name)) return name.text;
  return undefined;
}

function typeNameOfArg(node: TypeNode | undefined): string | undefined {
  if (!node) return undefined;
  if (isTypeReferenceNode(node) && isIdentifier(node.typeName)) return node.typeName.text;
  return undefined;
}

function dottedTypeName(name: EntityName): string | undefined {
  const parts: string[] = [];
  let node: EntityName = name;
  for (;;) {
    if (isIdentifier(node)) {
      parts.unshift(node.text);
      return parts.join('_');
    }
    parts.unshift(node.right.text);
    node = node.left;
  }
}

interface NamespaceStructs {
  readonly flattened: ReadonlySet<string>;
  readonly short: ReadonlyMap<string, string[]>;
  readonly topLevel: ReadonlySet<string>;
  readonly types: ReadonlySet<string>;
}

const NS_STRUCT_CACHE = new WeakMap<SourceFile, NamespaceStructs>();

function namespaceStructsOf(sourceFile: SourceFile): NamespaceStructs {
  const hit = NS_STRUCT_CACHE.get(sourceFile);
  if (hit) return hit;
  const flattened = new Set<string>();
  const short = new Map<string, string[]>();
  const topLevel = new Set<string>();
  const types = new Set<string>();
  for (const stmt of sourceFile.statements) {
    if (isClassDeclaration(stmt) && stmt.name) topLevel.add(stmt.name.text);
    if (isInterfaceDeclaration(stmt)) topLevel.add(stmt.name.text);
    if (isTypeAliasDeclaration(stmt)) topLevel.add(stmt.name.text);
  }
  const walk = (statements: readonly Statement[], prefix: string): void => {
    for (const stmt of statements) {
      if (isModuleDeclaration(stmt) && stmt.body) {
        const inner = prefix === '' ? stmt.name.text : `${prefix}_${stmt.name.text}`;
        if (isModuleBlock(stmt.body)) walk(stmt.body.statements, inner);
        else if (isModuleDeclaration(stmt.body)) walk([stmt.body], inner);
        continue;
      }
      if (prefix !== '' && (isInterfaceDeclaration(stmt) || isTypeAliasDeclaration(stmt))) {
        types.add(`${prefix}_${stmt.name.text}`);
      }
      if (prefix === '' || !isClassDeclaration(stmt) || !stmt.name) continue;
      const full = `${prefix}_${stmt.name.text}`;
      flattened.add(full);
      const prior = short.get(stmt.name.text);
      if (prior) prior.push(full);
      else short.set(stmt.name.text, [full]);
    }
  };
  walk(sourceFile.statements, '');
  const value: NamespaceStructs = { flattened, short, topLevel, types };
  NS_STRUCT_CACHE.set(sourceFile, value);
  return value;
}

function isKeywordTypeSyntax(node: TypeNode): boolean {
  switch (node.kind) {
    case SyntaxKind.AnyKeyword:
    case SyntaxKind.UnknownKeyword:
    case SyntaxKind.StringKeyword:
    case SyntaxKind.VoidKeyword:
    case SyntaxKind.NeverKeyword:
    case SyntaxKind.ObjectKeyword:
    case SyntaxKind.BigIntKeyword:
    case SyntaxKind.SymbolKeyword:
    case SyntaxKind.UndefinedKeyword:
    case SyntaxKind.NullKeyword:
      return true;
    default:
      return false;
  }
}

let collectionsHere = false;

export function withCollections<T>(fn: () => T): T {
  const was = collectionsHere;
  collectionsHere = true;
  try {
    return fn();
  } finally {
    collectionsHere = was;
  }
}

const MAP_VALUE_KINDS: ReadonlySet<ShaderType['kind']> = new Set([
  'scalar',
  'f64',
  'vec',
  'vec64',
  'mat',
  'struct',
  'array',
]);

function mapCollection(
  name: 'Map' | 'Set',
  typeNode: TypeReferenceNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  resolving: ReadonlySet<string> | undefined,
): ShaderType | undefined {
  const spelled = name === 'Map' ? 'Map<K, V>' : 'Set<K>';
  if (!collectionsHere) {
    pushDiag(
      diagnostics,
      sourceFile,
      typeNode,
      `A ${spelled} is a kernel function's parameter only: an exported function that takes an array with no size (Rule 8.22). Take it as a parameter of that function.`,
    );
    return undefined;
  }
  const args = typeNode.typeArguments ?? [];
  if (args.length !== (name === 'Map' ? 2 : 1)) {
    pushDiag(diagnostics, sourceFile, typeNode, `${name} takes the type arguments ${spelled}.`);
    return undefined;
  }
  const keyType = mapType(args[0], sourceFile, undefined, resolving, undefined);
  const keys = keysOf(keyType);
  const key = keys !== undefined ? 'u32' : typeNameOfArg(args[0]);
  if (key !== 'u32' && key !== 'i32' && key !== 'f32') {
    pushDiag(
      diagnostics,
      sourceFile,
      args[0] ?? typeNode,
      `The key K of a ${spelled} is u32, i32, f32 or a union of string literals: an open string or a shader object has no key id for ECMAScript to compare.`,
    );
    return undefined;
  }
  if (name === 'Set') return collectionKeyT({ kind: 'collection', key }, keyType!);
  const value = withoutCollections(() =>
    mapType(args[1], sourceFile, diagnostics, resolving, undefined),
  );
  if (value === undefined) return undefined;
  if (refuseOptionalAt(value, args[1] ?? typeNode, 'a Map value', sourceFile, diagnostics, spell))
    return undefined;
  if (!MAP_VALUE_KINDS.has(value.kind) || (value.kind === 'array' && value.size === undefined)) {
    pushDiag(
      diagnostics,
      sourceFile,
      args[1] ?? typeNode,
      `The value V of a Map<K, V> is a type an array may hold: a scalar, a vector, a matrix, a struct or an array with a size.`,
    );
    return undefined;
  }
  return collectionKeyT({ kind: 'collection', key, value }, keyType!);
}

function withoutCollections<T>(fn: () => T): T {
  const was = collectionsHere;
  collectionsHere = false;
  try {
    return fn();
  } finally {
    collectionsHere = was;
  }
}

function pushDiag(
  diagnostics: TsCompilerDiagnostic[] | undefined,
  sourceFile: SourceFile,
  node: Node | undefined,
  message: string,
  code: TsCode = TS_CODES.UNKNOWN_TYPE,
): void {
  if (!diagnostics) return;
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}

export function lookupTypeName(name: string): ShaderType | undefined {
  return SCALAR_AND_VEC_MAP[name];
}

function mapRecord(
  typeNode: TypeReferenceNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  resolving: ReadonlySet<string> | undefined,
  sizeOverrides?: ReadonlyMap<
    string,
    { readonly type: ShaderType; readonly default: number | boolean }
  >,
): ShaderType | undefined {
  const args = typeNode.typeArguments ?? [];
  if (args.length !== 2) {
    pushDiag(diagnostics, sourceFile, typeNode, 'Record takes the type arguments Record<K, V>.');
    return undefined;
  }
  const key = mapType(args[0], sourceFile, undefined, resolving, sizeOverrides);
  const values = keysOf(key) !== undefined ? undefined : numericRecordValues(args[0]!, sourceFile);
  if (values !== undefined && (values.length === 0 || values.some((v, i) => v !== i))) {
    pushDiag(
      diagnostics,
      sourceFile,
      args[0]!,
      `A numeric Record<K, V> needs the values 0 through N-1; "${args[0]!.getText(sourceFile)}" has ${values.length === 0 ? 'no values' : values.join(', ')}. Use consecutive values starting at 0.`,
    );
    return undefined;
  }
  if (keysOf(key) === undefined && values === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      args[0]!,
      `The key K of a Record<K, V> is a union of string literals, an enum or a union of integer literals with values 0 through N-1; ` +
        `"${args[0]!.getText(sourceFile)}" is none. An array or a Map is ` +
        `the type for an open set of keys.`,
    );
    return undefined;
  }
  const elem = mapType(args[1], sourceFile, diagnostics, resolving, sizeOverrides);
  if (elem === undefined) return undefined;
  if (refuseOptionalAt(elem, args[1]!, 'a Record value', sourceFile, diagnostics, spell))
    return undefined;
  if (elem.kind === 'collection' || (elem.kind === 'array' && elem.size === undefined)) {
    pushDiag(
      diagnostics,
      sourceFile,
      args[1]!,
      `The value V of a Record<K, V> is a type an array of a fixed size holds, and ` +
        `"${args[1]!.getText(sourceFile)}" is none.`,
    );
    return undefined;
  }
  return recordT(values === undefined ? key! : numericDomainT(i32T, () => values), elem, values);
}

function numericRecordValues(
  node: TypeNode,
  sourceFile: SourceFile,
): readonly number[] | undefined {
  let query = NUMERIC_RECORD_QUERIES.get(sourceFile);
  if (query === undefined) {
    const copy = parseSourceFile(sourceFile.fileName, sourceFile.text);
    const host: ts.CompilerHost = {
      getSourceFile: (name) => (name === copy.fileName ? copy : undefined),
      getDefaultLibFileName: () => '',
      writeFile: () => {},
      getCurrentDirectory: () => '',
      getCanonicalFileName: (name) => name,
      useCaseSensitiveFileNames: () => true,
      getNewLine: () => '\n',
      fileExists: (name) => name === copy.fileName,
      readFile: () => undefined,
    };
    const checker = ts
      .createProgram([copy.fileName], { noLib: true, noResolve: true, types: [] }, host)
      .getTypeChecker();
    const nodes = new Map<string, TypeNode>();
    const walk = (n: Node): void => {
      if (isTypeNode(n)) nodes.set(`${n.getStart(copy)}:${n.end}`, n);
      n.forEachChild(walk);
    };
    walk(copy);
    query = (original) => {
      const cloned = nodes.get(`${original.getStart(sourceFile)}:${original.end}`);
      if (cloned === undefined) return undefined;
      const type = checker.getTypeFromTypeNode(cloned);
      if (type.symbol?.declarations?.some((d) => isEnumDeclaration(d) && d.members.length === 0))
        return [];
      const members = type.isUnion() ? type.types : [type];
      if (!members.every((t) => t.isNumberLiteral())) return undefined;
      return [...new Set(members.map((t) => (t as NumberLiteralType).value))].sort((a, b) => a - b);
    };
    NUMERIC_RECORD_QUERIES.set(sourceFile, query);
  }
  return query(node);
}

const NUMERIC_RECORD_QUERIES = new WeakMap<
  SourceFile,
  (node: TypeNode) => readonly number[] | undefined
>();
