// Implements: Rule 12.1 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  BindingName,
  CanHaveModifiers,
  ClassDeclaration,
  ClassElement,
  EnumDeclaration,
  ImportDeclaration,
  ModuleBlock,
  Node,
  ParameterDeclaration,
  SignatureDeclaration,
  SourceFile,
  Statement,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isCaseBlock,
  isCatchClause,
  isClassDeclaration,
  isClassLikeDeclaration,
  isEnumDeclaration,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionTypeNode,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNamespaceImport,
  isParameterDeclaration,
  isPrivateIdentifier,
  isSourceFile,
  isTypeAliasDeclaration,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { foreignNameRemedy } from './foreign-names.js';
import { isCodeSignature } from './syntax/code-signature.js';
import { declaredNameOf } from './syntax/declared-name.js';
import { fileRunTable } from './source-file/run-state.js';

export type NameScopes = Iterable<Iterable<string>>;

function spellingDistance(a: string, b: string, max: number): number | undefined {
  let beforePrevious: number[] = [];
  let previous: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current: number[] = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const x = a[i - 1]!;
      const y = b[j - 1]!;
      let d: number;
      if (x === y) {
        d = previous[j - 1]!;
      } else {
        const substitution = x.toLowerCase() === y.toLowerCase() ? 0.1 : 2;
        d = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + substitution);
        if (i > 1 && j > 1 && x === b[j - 2] && a[i - 2] === y) {
          d = Math.min(d, beforePrevious[j - 2]! + 1);
        }
      }
      current.push(d);
      rowMin = Math.min(rowMin, d);
    }
    if (rowMin > max) return undefined;
    beforePrevious = previous;
    previous = current;
  }
  const distance = previous[b.length]!;
  return distance > max ? undefined : distance;
}

function closestIn(name: string, candidates: Iterable<string>): string | undefined {
  const maxLengthDifference = Math.max(2, Math.floor(name.length * 0.34));
  let bestDistance = Math.floor(name.length * 0.4) + 1;
  let best: string | undefined;
  for (const candidate of candidates) {
    if (candidate === name) continue;
    if (Math.abs(candidate.length - name.length) > maxLengthDifference) continue;
    if (candidate.length < 3 && candidate.toLowerCase() !== name.toLowerCase()) continue;
    const distance = spellingDistance(name, candidate, bestDistance - 0.1);
    if (distance === undefined) continue;
    bestDistance = distance;
    best = candidate;
  }
  return best;
}

export function similarName(name: string, scopes: NameScopes): string | undefined {
  for (const group of scopes) {
    const hit = closestIn(name, group);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

export const didYouMean = (name: string, prefix = ''): string => `Did you mean "${prefix}${name}"?`;

export function unknownNameRemedy(
  name: string,
  scopes: NameScopes,
  prefix = '',
): string | undefined {
  const foreign = foreignNameRemedy(name);
  if (foreign !== undefined) return foreign;
  const similar = similarName(name, scopes);
  return similar === undefined ? undefined : didYouMean(similar, prefix);
}

const otherNames = (name: string, scopes: NameScopes): NameScopes =>
  [...scopes].map((names) => [...names].filter((n) => n !== name));

export function unknownNameSentence(
  mistake: string,
  name: string,
  scopes: NameScopes,
  otherwise?: string,
  prefix = '',
): string {
  const remedy = unknownNameRemedy(name, otherNames(name, scopes), prefix) ?? otherwise;
  return remedy === undefined ? mistake : `${mistake} ${remedy}`;
}

export type NameMeaning = 'value' | 'callee' | 'type' | 'class';

function boundNames(pattern: BindingName): string[] {
  if (isIdentifier(pattern)) return [pattern.text];
  const out: string[] = [];
  for (const element of pattern.elements) {
    if (element.name !== undefined) out.push(...boundNames(element.name));
  }
  return out;
}

const holdsFunction = (d: VariableDeclaration): boolean =>
  d.initializer !== undefined &&
  (isArrowFunction(d.initializer) || isFunctionExpression(d.initializer));

const takesFunction = (p: ParameterDeclaration): boolean =>
  p.type !== undefined && isFunctionTypeNode(p.type);

function importedNames(st: ImportDeclaration): string[] {
  const clause = st.importClause;
  if (clause === undefined) return [];
  const out: string[] = [];
  if (clause.name !== undefined) out.push(clause.name.text);
  const bindings = clause.namedBindings;
  if (bindings !== undefined) {
    if (isNamespaceImport(bindings)) out.push(bindings.name.text);
    else for (const spec of bindings.elements) out.push(spec.name.text);
  }
  return out;
}

export function declaredValueNamesOf(sourceFile: SourceFile): ReadonlySet<string> {
  const cached = DECLARED_VALUES.get(sourceFile);
  if (cached !== undefined) return cached;
  const out = new Set<string>();
  const walk = (n: Node): void => {
    if (isVariableDeclaration(n) || isParameterDeclaration(n)) {
      for (const name of boundNames(n.name)) out.add(name);
    } else if (isImportDeclaration(n)) {
      for (const name of importedNames(n)) out.add(name);
    } else if (
      (isFunctionDeclaration(n) ||
        isFunctionExpression(n) ||
        isClassLikeDeclaration(n) ||
        isEnumDeclaration(n) ||
        isModuleDeclaration(n)) &&
      n.name !== undefined &&
      isIdentifier(n.name)
    ) {
      out.add(n.name.text);
    }
    n.forEachChild(walk);
  };
  walk(sourceFile);
  DECLARED_VALUES.set(sourceFile, out);
  return out;
}

const DECLARED_VALUES = fileRunTable<ReadonlySet<string>>();

function declaredNames(statements: readonly Statement[], meaning: NameMeaning): string[] {
  const out: string[] = [];
  for (const st of statements) {
    if (meaning === 'class') {
      const builds =
        (isClassDeclaration(st) &&
          !(st.modifiers?.some((m) => m.kind === SyntaxKind.AbstractKeyword) ?? false)) ||
        isModuleDeclaration(st);
      if (builds && st.name !== undefined && isIdentifier(st.name)) out.push(st.name.text);
      continue;
    }
    if (isImportDeclaration(st)) {
      out.push(...importedNames(st));
      continue;
    }
    if (meaning === 'type') {
      if (
        (isClassDeclaration(st) ||
          isInterfaceDeclaration(st) ||
          isTypeAliasDeclaration(st) ||
          isEnumDeclaration(st)) &&
        st.name !== undefined
      ) {
        out.push(st.name.text);
      }
      continue;
    }
    if (isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (meaning === 'value' || holdsFunction(d)) out.push(...boundNames(d.name));
      }
    } else if (isFunctionDeclaration(st) && st.name !== undefined) {
      out.push(st.name.text);
    } else if (
      meaning === 'value' &&
      (isClassDeclaration(st) || isEnumDeclaration(st) || isModuleDeclaration(st)) &&
      st.name !== undefined &&
      isIdentifier(st.name)
    ) {
      out.push(st.name.text);
    }
  }
  return out;
}

function parameterNames(fn: SignatureDeclaration, meaning: NameMeaning): string[] {
  if (meaning === 'class') return [];
  if (meaning === 'type') return (fn.typeParameters ?? []).map((tp) => tp.name.text);
  const out: string[] = [];
  for (const p of fn.parameters) {
    if (meaning === 'value' || takesFunction(p)) out.push(...boundNames(p.name));
  }
  if (meaning === 'value' && isFunctionExpression(fn) && fn.name !== undefined) {
    out.push(fn.name.text);
  }
  return out;
}

export function namesInScope(node: Node, meaning: NameMeaning): string[][] {
  const scopes: string[][] = [];
  let from: Node = node;
  for (let at: Node | undefined = node.parent; at !== undefined; from = at, at = at.parent) {
    const names: string[] = [];
    if (isBlock(at) || isSourceFile(at) || isModuleBlock(at)) {
      names.push(...declaredNames(at.statements, meaning));
      if (isBlock(at) && isCodeSignature(at.parent) && meaning !== 'type') {
        names.push(...parameterNames(at.parent, meaning));
      }
    } else if (isCodeSignature(at)) {
      const body = (at as { readonly body?: Node }).body;
      if (meaning === 'type' || body === undefined || !isBlock(body) || from !== body) {
        names.push(...parameterNames(at, meaning));
      }
    } else if (isCaseBlock(at)) {
      for (const clause of at.clauses) names.push(...declaredNames(clause.statements, meaning));
    } else if (
      (meaning === 'value' || meaning === 'callee') &&
      (isForStatement(at) || isForOfStatement(at) || isForInStatement(at)) &&
      at.initializer !== undefined &&
      isVariableDeclarationList(at.initializer)
    ) {
      for (const d of at.initializer.declarations) {
        if (meaning === 'value' || holdsFunction(d)) names.push(...boundNames(d.name));
      }
    } else if (meaning === 'value' && isCatchClause(at) && at.variableDeclaration !== undefined) {
      names.push(...boundNames(at.variableDeclaration.name));
    } else if (
      meaning === 'type' &&
      (isClassLikeDeclaration(at) || isInterfaceDeclaration(at) || isTypeAliasDeclaration(at))
    ) {
      names.push(...(at.typeParameters ?? []).map((tp) => tp.name.text));
    }
    if (names.length > 0) scopes.push(names);
  }
  return scopes;
}

function declarationNamed(
  sourceFile: SourceFile,
  flat: string,
): ClassDeclaration | EnumDeclaration | ModuleBlock | undefined {
  const visit = (
    statements: readonly Statement[],
    prefix: string,
  ): ClassDeclaration | EnumDeclaration | ModuleBlock | undefined => {
    for (const st of statements) {
      if (
        (isClassDeclaration(st) || isEnumDeclaration(st)) &&
        st.name !== undefined &&
        `${prefix}${st.name.text}` === flat
      ) {
        return st;
      }
      if (isModuleDeclaration(st) && isIdentifier(st.name)) {
        let body = st.body;
        let inner = `${prefix}${st.name.text}`;
        while (body !== undefined && isModuleDeclaration(body)) {
          inner = `${inner}_${body.name.text}`;
          body = body.body;
        }
        if (body === undefined || !isModuleBlock(body)) continue;
        if (inner === flat) return body;
        const hit = visit(body.statements, `${inner}_`);
        if (hit !== undefined) return hit;
      }
    }
    return undefined;
  };
  return visit(sourceFile.statements, '');
}

const isStatic = (m: ClassElement): boolean =>
  (m as CanHaveModifiers).getModifiers()?.some((k) => k.kind === SyntaxKind.StaticKeyword) ?? false;

const writtenName = (m: ClassElement): string | undefined => {
  const name = declaredNameOf(m);
  return name !== undefined && (isIdentifier(name) || isPrivateIdentifier(name))
    ? name.text
    : undefined;
};

export function staticMemberNames(cls: string, sourceFile: SourceFile): string[] {
  const decl = declarationNamed(sourceFile, cls);
  if (decl === undefined || !isClassDeclaration(decl)) return [];
  return decl.members.flatMap((m) => {
    const name = isStatic(m) ? writtenName(m) : undefined;
    return name === undefined ? [] : [name];
  });
}

export function staticMembersOf(
  cls: string,
  member: string,
  sourceFile: SourceFile,
): readonly ClassElement[] {
  const decl = declarationNamed(sourceFile, cls);
  if (decl === undefined || !isClassDeclaration(decl)) return [];
  return decl.members.filter((m) => isStatic(m) && writtenName(m) === member);
}

export function methodNames(cls: string, sourceFile: SourceFile): string[] {
  const decl = declarationNamed(sourceFile, cls);
  if (decl === undefined || !isClassDeclaration(decl)) return [];
  return decl.members.flatMap((m) => {
    const name = isMethodDeclaration(m) && !isStatic(m) ? writtenName(m) : undefined;
    return name === undefined ? [] : [name];
  });
}

export function enumMemberNames(enumName: string, sourceFile: SourceFile): string[] {
  const decl = declarationNamed(sourceFile, enumName);
  if (decl === undefined || !isEnumDeclaration(decl)) return [];
  return decl.members.flatMap((m) => (isIdentifier(m.name) ? [m.name.text] : []));
}

export function namespaceFunctionNames(ns: string, sourceFile: SourceFile): string[] {
  const decl = declarationNamed(sourceFile, ns);
  if (decl === undefined || !isModuleBlock(decl)) return [];
  return decl.statements.flatMap((st) =>
    isFunctionDeclaration(st) && st.name !== undefined ? [st.name.text] : [],
  );
}
