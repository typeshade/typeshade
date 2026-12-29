// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type {
  ClassElement,
  ClassLikeDeclaration,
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
  isPropertyDeclaration,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { emittedMemberName, writtenMemberName } from './class-names/member-names.js';
import { holdsFunction } from './class-names/method-shape.js';
import { freeName } from './lower/function/taken-names.js';
import { accessorHalf } from './class-names/accessor-half.js';
import { NAMES, type Joined } from './joined-names/table.js';
import { givesFunction, holdsFunctionValue } from './joined-names/function-value.js';
import { isConstantName } from './joined-names/constants.js';
import { isStaticMember } from './class-names/member-modifiers.js';

interface Claim {
  readonly owner: string;
  readonly role: string;
  readonly member: string;
  readonly base: string;
  readonly besideConstants?: boolean;
}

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
  const isHolder =
    !isHeld &&
    isPropertyDeclaration(member) &&
    isStaticMember(member) &&
    member.initializer !== undefined &&
    givesFunction(member.initializer);
  if (!isMethodDeclaration(member) && half === undefined && !isHeld && !isHolder) return undefined;
  const name = (member as { readonly name?: Parameters<typeof writtenMemberName>[0] }).name;
  const written = name === undefined ? undefined : writtenMemberName(name);
  if (written === undefined) return undefined;
  const bare = emittedMemberName(written);
  const base = half === undefined ? `${struct}_${bare}` : `${struct}_${half}_${bare}`;
  return {
    owner: struct,
    role: half ?? 'm',
    member: bare,
    base,
    besideConstants: isHolder,
  };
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

function claim(into: Joined, of: Claim, sourceFile: SourceFile): string {
  const { owner, role, member, base, besideConstants } = of;
  const key = JSON.stringify([owner, role, member]);
  const had = into.given.get(key);
  if (had !== undefined) return had;
  const isHeld = (name: string): boolean => into.functions.has(name) || into.taken.has(name);
  const isWritten = (name: string): boolean =>
    into.written.has(name) || into.inNamespaces.has(name);
  const isShared = (name: string): boolean =>
    isHeld(name) || (besideConstants === true && isConstantName(sourceFile, name));
  const name = isShared(base) ? freeName(base, (next) => isShared(next) || isWritten(next)) : base;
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
    inText: new Map(),
  };
  NAMES.set(sourceFile, made);
  const claims: Claim[] = [];
  walk(sourceFile.statements, [], made, claims);
  for (const c of claims) claim(made, c, sourceFile);
  return made;
}

const joined = (sourceFile: SourceFile, of: Claim): string =>
  claim(tableOf(sourceFile), of, sourceFile);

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
