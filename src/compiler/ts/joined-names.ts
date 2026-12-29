// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type {
  ClassElement,
  ClassLikeDeclaration,
  Node,
  SourceFile,
  Statement,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isConstructorDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isArrowFunction,
  isFunctionExpression,
  isPropertyAccessExpression,
  isVariableDeclaration,
  isPropertyDeclaration,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { emittedMemberName, writtenMemberName } from './class-names/member-names.js';
import { holdsFunction } from './class-names/method-shape.js';
import { fileValueNamed } from './file-value.js';
import { declarationOf } from './lower/closures.js';
import { stageCallOf } from './stage-call.js';
import { writtenUnder } from './syntax/written-under.js';
import { freeName } from './lower/function/taken-names.js';
import { accessorHalf } from './lower/class-methods/member-lookup.js';
import { fileRunTable } from './source-file/run-state.js';

interface Claim {
  readonly owner: string;
  readonly role: string;
  readonly member: string;
  readonly base: string;
}

interface Joined {
  readonly written: Set<string>;
  readonly functions: Set<string>;
  readonly inNamespaces: Set<string>;
  readonly taken: Set<string>;
  readonly renamed: Map<string, string>;
  readonly given: Map<string, string>;
}

const NAMES = fileRunTable<Joined>();

const FILES = new WeakMap<ReadonlyMap<string, unknown>, SourceFile>();

export const noteSourceFile = (
  callees: ReadonlyMap<string, unknown>,
  sourceFile: SourceFile,
): void => void FILES.set(callees, sourceFile);

export function sourceFileOf(callees: ReadonlyMap<string, unknown>): SourceFile | undefined {
  const noted = FILES.get(callees);
  if (noted === undefined && callees.size > 0) {
    throw new Error('A table of functions has no source file: noteSourceFile was not called.');
  }
  return noted;
}

function memberClaim(struct: string, member: ClassElement): Claim | undefined {
  if (isConstructorDeclaration(member)) return ctorClaim(struct);
  const half = isMethodDeclaration(member) ? undefined : accessorHalf(member);
  const isHeld = isPropertyDeclaration(member) && holdsFunction(member);
  if (!isMethodDeclaration(member) && half === undefined && !isHeld) return undefined;
  const name = (member as { readonly name?: Parameters<typeof writtenMemberName>[0] }).name;
  const written = name === undefined ? undefined : writtenMemberName(name);
  if (written === undefined) return undefined;
  const bare = emittedMemberName(written);
  const base = half === undefined ? `${struct}_${bare}` : `${struct}_${half}_${bare}`;
  return { owner: struct, role: half ?? 'm', member: bare, base };
}

const ctorClaim = (struct: string): Claim => ({
  owner: struct,
  role: 'new',
  member: '',
  base: `${struct}_new`,
});

const claimsOfClass = (struct: string, cls: ClassLikeDeclaration): Claim[] => [
  ...cls.members.flatMap((m) => memberClaim(struct, m) ?? []),
  ctorClaim(struct),
];

const boundNames = (name: VariableDeclaration['name']): string[] =>
  isIdentifier(name)
    ? [name.text]
    : name.elements.flatMap((e) => (e.name === undefined ? [] : boundNames(e.name)));

function declaredBy(statement: Statement): readonly string[] {
  if (isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap((d) => boundNames(d.name));
  }
  const named =
    isFunctionDeclaration(statement) ||
    isClassDeclaration(statement) ||
    isInterfaceDeclaration(statement) ||
    isTypeAliasDeclaration(statement) ||
    isEnumDeclaration(statement);
  return named && statement.name !== undefined ? [statement.name.text] : [];
}

function holdsFunctionValue(decl: Node, seen = new Set<Node>()): boolean {
  if (isFunctionDeclaration(decl)) return true;
  if (!isVariableDeclaration(decl) || decl.initializer === undefined || seen.has(decl)) {
    return false;
  }
  seen.add(decl);
  const statement = decl.parent.parent;
  if (isVariableStatement(statement) && stageCallOf(statement) !== undefined) return true;
  const at = writtenUnder(decl.initializer);
  if (isArrowFunction(at) || isFunctionExpression(at)) return true;
  if (isIdentifier(at)) {
    const of = declarationOf(at);
    return of !== undefined && holdsFunctionValue(of, seen);
  }
  if (!isPropertyAccessExpression(at)) return false;
  const root = isIdentifier(at.expression) ? declarationOf(at.expression) : undefined;
  if (root !== undefined && isClassDeclaration(root)) {
    return root.members.some(
      (m) =>
        (isMethodDeclaration(m) || (isPropertyDeclaration(m) && holdsFunction(m))) &&
        writtenMemberName(m.name) === at.name.text,
    );
  }
  const member = fileValueNamed(at);
  return member !== undefined && holdsFunctionValue(member, seen);
}

function noteTopLevel(statement: Statement, into: Joined): void {
  if (isFunctionDeclaration(statement) && statement.name !== undefined) {
    into.functions.add(statement.name.text);
  }
  if (!isVariableStatement(statement)) return;
  for (const d of statement.declarationList.declarations) {
    if (isIdentifier(d.name) && holdsFunctionValue(d)) into.functions.add(d.name.text);
  }
}

function walk(
  statements: readonly Statement[],
  path: readonly string[],
  into: Joined,
  claims: Claim[],
): void {
  for (const st of statements) {
    if (isModuleDeclaration(st)) {
      const { body } = st;
      if (body === undefined || !isIdentifier(st.name)) continue;
      const inner = [...path, st.name.text];
      if (isModuleBlock(body)) walk(body.statements, inner, into, claims);
      else if (isModuleDeclaration(body)) walk([body], inner, into, claims);
      continue;
    }
    if (path.length === 0) noteTopLevel(st, into);
    for (const name of declaredBy(st)) {
      if (path.length === 0) into.written.add(name);
      else into.inNamespaces.add([...path, name].join('_'));
    }
    if (isClassDeclaration(st) && st.name !== undefined && st.typeParameters === undefined) {
      claims.push(...claimsOfClass([...path, st.name.text].join('_'), st));
    }
  }
}

function claim(into: Joined, { owner, role, member, base }: Claim): string {
  const key = JSON.stringify([owner, role, member]);
  const had = into.given.get(key);
  if (had !== undefined) return had;
  const isHeld = (name: string): boolean => into.functions.has(name) || into.taken.has(name);
  const isWritten = (name: string): boolean =>
    into.written.has(name) || into.inNamespaces.has(name);
  const name = isHeld(base) ? freeName(base, (next) => isHeld(next) || isWritten(next)) : base;
  if (name !== base) into.renamed.set(name, base);
  into.given.set(key, name);
  into.taken.add(name);
  return name;
}

function tableOf(sourceFile: SourceFile): Joined {
  const had = NAMES.get(sourceFile);
  if (had !== undefined) return had;
  const made: Joined = {
    written: new Set(),
    functions: new Set(),
    inNamespaces: new Set(),
    taken: new Set(),
    renamed: new Map(),
    given: new Map(),
  };
  NAMES.set(sourceFile, made);
  const claims: Claim[] = [];
  walk(sourceFile.statements, [], made, claims);
  for (const c of claims) claim(made, c);
  return made;
}

const joined = (sourceFile: SourceFile, of: Claim): string => claim(tableOf(sourceFile), of);

export const isRenamed = (sourceFile: SourceFile, emitted: string): boolean =>
  NAMES.get(sourceFile)?.renamed.has(emitted) === true;

export function unnumberedName(sourceFile: SourceFile, emitted: string): string | undefined {
  const table = NAMES.get(sourceFile);
  if (table === undefined || table.written.has(emitted) || table.inNamespaces.has(emitted)) {
    return undefined;
  }
  let out = emitted;
  for (const [numbered, base] of [...table.renamed].sort(([a], [b]) => b.length - a.length)) {
    out = out.replace(new RegExp(`(?<=^|_)${numbered}(?=_|$)`, 'g'), base);
  }
  return out === emitted ? undefined : out;
}

export const methodFnName = (sourceFile: SourceFile, struct: string, member: string): string =>
  joined(sourceFile, {
    owner: struct,
    role: 'm',
    member,
    base: `${struct}_${member}`,
  });

export const accessorFnName = (
  sourceFile: SourceFile,
  struct: string,
  half: 'get' | 'set',
  written: string,
): string => {
  const member = emittedMemberName(written);
  return joined(sourceFile, {
    owner: struct,
    role: half,
    member,
    base: `${struct}_${half}_${member}`,
  });
};

export const ctorFnName = (sourceFile: SourceFile, struct: string): string =>
  joined(sourceFile, ctorClaim(struct));

export const superFnName = (
  sourceFile: SourceFile,
  struct: string,
  base: string,
  member: string,
  half?: 'get' | 'set',
): string =>
  joined(sourceFile, {
    owner: struct,
    role: `super ${base} ${half ?? ''}`,
    member,
    base: `${struct}_super_${base}_${half === undefined ? '' : `${half}_`}${member}`,
  });

export const baseCtorFnName = (sourceFile: SourceFile, target: string, base: string): string =>
  joined(sourceFile, {
    owner: target,
    role: `super ${base} new`,
    member: '',
    base: `${target}_super_${base}_new`,
  });
