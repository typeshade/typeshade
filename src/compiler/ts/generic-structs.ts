import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  ExpressionWithTypeArguments,
  Identifier,
  InterfaceDeclaration,
  NewExpression,
  Node,
  SourceFile,
  Statement,
  TypeReferenceNode,
  TypeNode,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isExpressionWithTypeArguments,
  isFunctionDeclaration,
  isHeritageClause,
  isIdentifier,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNewExpression,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import type { ShaderType } from '../../core/ir/types.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { makeDiagnostic } from './diagnostic.js';
import { refusedTypesOf } from './type-map/refused-types.js';
import { TS_CODES } from './codes.js';
import { typeParameterNames } from './generics.js';
import { declaresContractMember } from './structs/contract-declared.js';
import { mapTsTypeToShaderType } from './type-map.js';
import { authorTypeText, writtenText } from './written-context.js';
import { genericKeyAt, nameNodeOf, type GenericUse } from './generic-structs/scope.js';
import { structInstanceName } from './generic-structs/instance-names.js';
import { fileRunTable } from './source-file/run-state.js';

export interface StructInstance {
  readonly name: string;
  readonly binding: ReadonlyMap<string, ShaderType> | undefined;
  readonly args?: string;
}

interface GenericParam {
  readonly name: string;
  readonly fallback: TypeNode | undefined;
}

function genericDeclaration(
  stmt: Statement,
  prefix: string,
): ((ClassDeclaration | InterfaceDeclaration) & { name: Identifier }) | undefined {
  if (isClassDeclaration(stmt) && stmt.name) return stmt as ClassDeclaration & { name: Identifier };
  if (isInterfaceDeclaration(stmt) && prefix === '' && declaresContractMember(stmt.members))
    return stmt;
  return undefined;
}

export function genericClasses(sourceFile: SourceFile): Map<string, readonly GenericParam[]> {
  const out = new Map<string, readonly GenericParam[]>();
  const walk = (statements: readonly Statement[], prefix: string): void => {
    for (const stmt of statements) {
      if (isModuleDeclaration(stmt) && stmt.body) {
        const inner = prefix === '' ? stmt.name.text : `${prefix}_${stmt.name.text}`;
        if (isModuleBlock(stmt.body)) walk(stmt.body.statements, inner);
        else if (isModuleDeclaration(stmt.body)) walk([stmt.body], inner);
        continue;
      }
      const declared = genericDeclaration(stmt, prefix);
      if (declared === undefined) continue;
      const params = (declared.typeParameters ?? []).map((p) => ({
        name: p.name.text,
        fallback: p.defaultType,
      }));
      if (params.length > 0) {
        out.set(prefix === '' ? declared.name.text : `${prefix}_${declared.name.text}`, params);
      }
    }
  };
  walk(sourceFile.statements, '');
  return out;
}

export function writtenInstances(
  sourceFile: SourceFile,
  generics: ReadonlyMap<string, readonly GenericParam[]>,
  mapType: (node: TypeNode) => ShaderType | undefined,
  diagnostics: TsCompilerDiagnostic[],
): Map<string, StructInstance[]> {
  const out = new Map<string, StructInstance[]>();
  if (generics.size === 0) return out;
  const seen = new Set<string>();
  const inScope: string[] = [];
  const record = (at: GenericUse, shown: string, lenient?: true, skipScoped?: true): void => {
    const key = genericKeyAt(at, generics, sourceFile);
    if (key === undefined) return;
    const args = at.typeArguments ?? [];
    const base = writtenText(nameNodeOf(at));
    if (refusedTypesOf(sourceFile)?.has(base) === true) return;
    const params = generics.get(key)!;
    const read = readArguments(args, params);
    if (read === undefined) {
      if (lenient) return;
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          at,
          arityMessage(base, params, args.length),
          TS_CODES.ARITY_MISMATCH,
        ),
      );
      return;
    }
    if (args.length > params.length) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          at,
          arityMessage(base, params, args.length),
          TS_CODES.ARITY_MISMATCH,
        ),
      );
    }
    const bound = new Map<string, ShaderType>();
    for (const [i, node] of read.entries()) {
      const written = node.getText(sourceFile);
      if (inScope.includes(written)) {
        if (skipScoped) return;
        diagnostics.push(
          makeDiagnostic(
            sourceFile,
            node,
            `"${shown}" is written with the type parameter "${written}", which names no layout ` +
              `until the declaration around it is instantiated. A struct is collected before ` +
              `anything is lowered against it, so its type arguments have to be concrete: ` +
              `write "${base}<f32>" (or whichever types this file uses) at the use sites.`,
            TS_CODES.UNKNOWN_TYPE,
          ),
        );
        return;
      }
      const mapped = mapType(node);
      if (!mapped) return;
      bound.set(params[i]!.name, mapped);
    }
    const name = structInstanceName(
      sourceFile,
      key,
      params.map((p) => bound.get(p.name)!),
    );
    usesOfInstances(sourceFile).set(name, [...(usesOfInstances(sourceFile).get(name) ?? []), at]);
    if (seen.has(name)) return;
    seen.add(name);
    const into = out.get(key) ?? [];
    into.push({ name, binding: bound, args: read.map((n) => n.getText()).join(', ') });
    out.set(key, into);
  };

  const visit = (node: Node): void => {
    const own = ownTypeParameters(node);
    if (own.length > 0) inScope.push(...own);
    if (isTypeReferenceNode(node)) {
      record(node, node.getText(sourceFile), undefined, implemented(node) ? true : undefined);
    }
    if (isExpressionWithTypeArguments(node) && isIdentifier(node.expression)) {
      record(node, node.getText(sourceFile));
    }
    if (isNewExpression(node)) {
      record(node, `new ${node.getText(sourceFile).slice(4)}`, true);
    }
    node.forEachChild(visit);
    if (own.length > 0) inScope.length -= own.length;
  };
  sourceFile.forEachChild(visit);
  return out;
}

function implemented(node: TypeReferenceNode): boolean {
  return isHeritageClause(node.parent) && node.parent.token === SyntaxKind.ImplementsKeyword;
}

function readArguments(
  args: readonly TypeNode[],
  params: readonly GenericParam[],
): readonly TypeNode[] | undefined {
  const out: TypeNode[] = [];
  for (const [i, param] of params.entries()) {
    const node = args[i] ?? param.fallback;
    if (node === undefined) return undefined;
    out.push(node);
  }
  return out;
}

function arityMessage(base: string, params: readonly GenericParam[], got: number): string {
  const required = params.filter((p) => p.fallback === undefined).length;
  const takes =
    required === params.length
      ? String(params.length)
      : `${String(required)} to ${String(params.length)}`;
  return `"${base}" takes ${takes} type argument(s), got ${String(got)}.`;
}

function ownTypeParameters(node: Node): readonly string[] {
  if (
    isFunctionDeclaration(node) ||
    isClassDeclaration(node) ||
    isMethodDeclaration(node) ||
    isInterfaceDeclaration(node) ||
    isTypeAliasDeclaration(node)
  ) {
    return [...typeParameterNames(node.typeParameters)];
  }
  return [];
}

export function genericStructName(
  use: TypeReferenceNode | ExpressionWithTypeArguments,
  sourceFile: SourceFile,
  mapArgument: (node: TypeNode) => ShaderType | undefined = (node) =>
    mapTsTypeToShaderType(node, sourceFile, undefined),
): string | undefined {
  const generics = classesOf(sourceFile);
  const key = genericKeyAt(use, generics, sourceFile);
  if (key === undefined) return undefined;
  const read = readArguments(use.typeArguments ?? [], generics.get(key)!);
  if (read === undefined) return undefined;
  const bound: ShaderType[] = [];
  for (const node of read) {
    const mapped = mapArgument(node);
    if (!mapped) return undefined;
    bound.push(mapped);
  }
  return structInstanceName(sourceFile, key, bound);
}

export function namesGenericClass(use: GenericUse, sourceFile: SourceFile): boolean {
  return genericKeyAt(use, classesOf(sourceFile), sourceFile) !== undefined;
}

export function isGenericClass(emitted: string, sourceFile: SourceFile): boolean {
  return classesOf(sourceFile).has(emitted);
}

const CLASSES = fileRunTable<Map<string, readonly GenericParam[]>>();

function classesOf(sourceFile: SourceFile): Map<string, readonly GenericParam[]> {
  const hit = CLASSES.get(sourceFile);
  if (hit !== undefined) return hit;
  const made = genericClasses(sourceFile);
  CLASSES.set(sourceFile, made);
  return made;
}

export function newInstanceName(
  node: NewExpression,
  key: string,
  sourceFile: SourceFile,
): string | undefined {
  const args = node.typeArguments ?? [];
  const generics = classesOf(sourceFile);
  if (!generics.has(key)) return undefined;
  if (args.length === 0) {
    const only = instancesOf(sourceFile).get(key) ?? [];
    if (only.length === 1) return only[0]!.name;
  }
  const read = readArguments(args, generics.get(key)!);
  if (read === undefined) return undefined;
  const bound: ShaderType[] = [];
  for (const arg of read) {
    const mapped = mapTsTypeToShaderType(arg, sourceFile, undefined);
    if (!mapped) return undefined;
    bound.push(mapped);
  }
  return structInstanceName(sourceFile, key, bound);
}

export function writtenInstanceName(
  node: NewExpression,
  sourceFile: SourceFile,
): string | undefined {
  const key = genericKeyAt(node, classesOf(sourceFile), sourceFile);
  return key === undefined ? undefined : newInstanceName(node, key, sourceFile);
}

export function ambiguousNew(
  key: string,
  written: string,
  sourceFile: SourceFile,
): string | undefined {
  if (!classesOf(sourceFile).has(key)) return undefined;
  const instances = (instancesOf(sourceFile).get(key) ?? []).map(
    (i) =>
      `${written}<${i.args ?? [...(i.binding?.values() ?? [])].map(authorTypeText).join(', ')}>`,
  );
  if (instances.length === 0) {
    return (
      `"${written}" is generic, and nothing in this file says what to build it at. A struct is ` +
      `one layout, so each set of type arguments is a struct of its own: write ` +
      `"new ${written}<f32>(…)" with the type you mean, the way TypeScript lets you write it.`
    );
  }
  return (
    `"${written}" is generic and this file writes it at ${String(instances.length)} sets of type ` +
    `arguments (${instances.join(', ')}), so "new ${written}(…)" does not say which one to ` +
    `build. Write the type argument: "new ${written}<f32>(…)".`
  );
}

const INSTANCES = fileRunTable<Map<string, StructInstance[]>>();

function instancesOf(sourceFile: SourceFile): Map<string, StructInstance[]> {
  const hit = INSTANCES.get(sourceFile);
  if (hit !== undefined) return hit;
  const made = writtenInstances(
    sourceFile,
    classesOf(sourceFile),
    (node) => mapTsTypeToShaderType(node, sourceFile, undefined),
    [],
  );
  INSTANCES.set(sourceFile, made);
  return made;
}

export function writtenInstanceArgs(name: string, sourceFile: SourceFile): string | undefined {
  for (const list of instancesOf(sourceFile).values()) {
    const hit = list.find((i) => i.name === name);
    if (hit !== undefined) return hit.args;
  }
  return undefined;
}

const INSTANCE_USES = fileRunTable<Map<string, Node[]>>();
const usesOfInstances = (sourceFile: SourceFile): Map<string, Node[]> => {
  let uses = INSTANCE_USES.get(sourceFile);
  if (uses === undefined) INSTANCE_USES.set(sourceFile, (uses = new Map()));
  return uses;
};

export function instanceUsesOf(sourceFile: SourceFile, name: string): readonly Node[] {
  return INSTANCE_USES.get(sourceFile)?.get(name) ?? [];
}
