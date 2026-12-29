// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { SyntaxKind, canHaveModifiers } from 'typescript/ast';
import type {
  ClassDeclaration,
  ClassLikeDeclaration,
  EnumDeclaration,
  Node,
  SourceFile,
  Statement,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isIdentifier,
  isModuleDeclaration,
  isPrivateIdentifier,
  isSourceFile,
  isVariableStatement,
} from 'typescript/ast/is';
import { emittedMemberName, writtenMemberName } from '../class-names/member-names.js';
import { holdsFunction } from '../class-names/method-shape.js';
import { namespaceBeside, valueDeclaredIn } from '../declared-name.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { staticFieldsOf } from '../class-names/own-static-fields.js';
import { freeName } from '../lower/function/taken-names.js';
import { eachNamespaceStatement, namespaceMemberName } from '../namespaces.js';
import { boundNames } from '../patterns/bound-names.js';
import { fileRunTable } from '../source-file/run-state.js';
import { exportsDeclaration } from '../syntax/exports-declaration.js';
import { literally } from '../syntax/literal-pattern.js';
import { staticConstName } from '../static-const-name.js';
import { givesFunction, holdsFunctionValue } from './function-value.js';

type Owner = ClassLikeDeclaration | EnumDeclaration;

interface Claim {
  readonly owner: Owner;
  readonly member: string;
  readonly written: string;
  readonly isExported: boolean;
  readonly isValue: boolean;
  readonly isTwice: boolean;
  readonly place: string;
}

interface Constants {
  readonly names: Map<Node, Map<string, string>>;
  readonly occupied: Set<string>;
  readonly shown: Map<string, string>;
  readonly byWritten: Map<string, string[]>;
}

const CONSTANTS = fileRunTable<Constants>();

const isOwner = (node: Node): node is ClassDeclaration | EnumDeclaration =>
  isClassDeclaration(node) || isEnumDeclaration(node);

const hasExport = (node: Node): boolean =>
  canHaveModifiers(node) &&
  (node.getModifiers()?.some((m) => m.kind === SyntaxKind.ExportKeyword) ?? false);

function isReachable(statement: Statement): boolean {
  const file = statement.parent;
  if (isSourceFile(file) && isOwner(statement) && statement.name !== undefined) {
    return exportsDeclaration(file, statement, statement.name.text);
  }
  if (!hasExport(statement)) return false;
  for (let at: Node | undefined = statement.parent; at !== undefined; at = at.parent) {
    if (isModuleDeclaration(at) && !hasExport(at) && !isModuleDeclaration(at.parent)) return false;
  }
  return true;
}

function claimsOf(statement: Statement, place: string): Claim[] {
  if (!isOwner(statement)) return [];
  const isExported = isReachable(statement);
  if (statement.name === undefined) return [];
  const merged = namespaceBeside(statement);
  const isTwice = (name: string): boolean =>
    merged !== undefined && valueDeclaredIn(merged, name) !== undefined;
  if (isEnumDeclaration(statement)) {
    return statement.members.flatMap(({ name }) => {
      if (!isIdentifier(name)) return [];
      const member = name.text;
      const rest = { isExported, isValue: true, isTwice: isTwice(member), place };
      return [{ owner: statement, member, written: member, ...rest }];
    });
  }
  return staticFieldsOf(statement).flatMap((field) => {
    const written = writtenMemberName(field.name);
    if (written === undefined || holdsFunction(field)) return [];
    return {
      owner: statement,
      member: emittedMemberName(written),
      written,
      isExported: isExported && !isPrivateIdentifier(field.name),
      isValue: field.initializer === undefined || !givesFunction(field.initializer),
      isTwice: isTwice(written),
      place,
    };
  });
}

function declaredValues(statement: Statement, prefix: string): string[] {
  if (!isVariableStatement(statement)) return [];
  return statement.declarationList.declarations
    .filter((d) => !holdsFunctionValue(d))
    .flatMap((d) => boundNames(d.name))
    .map((name) => (prefix === '' ? name : namespaceMemberName(prefix, name)));
}

const isInText = (sourceFile: SourceFile, name: string): boolean =>
  new RegExp(`(?<![A-Za-z0-9_$])${literally(name)}(?![A-Za-z0-9_$])`).test(sourceFile.text);

function tableOf(sourceFile: SourceFile): Constants {
  const had = CONSTANTS.get(sourceFile);
  if (had !== undefined) return had;
  const made: Constants = {
    names: new Map(),
    occupied: new Set(),
    shown: new Map(),
    byWritten: new Map(),
  };
  CONSTANTS.set(sourceFile, made);
  const claims: Claim[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (statement, prefix) => {
    for (const name of declaredValues(statement, prefix)) made.occupied.add(name);
    claims.push(...claimsOf(statement, prefix));
  });
  claims.sort((a, b) => Number(b.isExported) - Number(a.isExported));
  const declaredIn = new Map<string, Set<Owner>>();
  const keyOf = ({ place, owner, member }: Claim): string =>
    JSON.stringify([place, owner.name!.text, member]);
  for (const claim of claims) {
    const owners = declaredIn.get(keyOf(claim)) ?? new Set();
    declaredIn.set(keyOf(claim), owners.add(claim.owner));
  }
  for (const claim of claims) {
    const isTwice = claim.isTwice || declaredIn.get(keyOf(claim))!.size > 1;
    give(sourceFile, made, { ...claim, isTwice });
  }
  return made;
}

function give(sourceFile: SourceFile, made: Constants, claim: Claim): void {
  const { owner, member, written, isValue, isTwice } = claim;
  const ownerName = owner.name!.text;
  const own = made.names.get(owner) ?? new Map<string, string>();
  made.names.set(owner, own);
  if (own.has(member)) return;
  const base = staticConstName(ownerName, member);
  const isTaken = (name: string): boolean =>
    made.occupied.has(name) || made.shown.has(name) || isInText(sourceFile, name);
  const name = !isTwice && made.occupied.has(base) ? freeName(base, isTaken) : base;
  own.set(member, name);
  if (name !== base) made.shown.set(name, `${ownerName}.${written}`);
  if (isValue) made.occupied.add(name);
  const key = `${ownerName}.${written}`;
  made.byWritten.set(key, [...(made.byWritten.get(key) ?? []), name]);
}

export function constantNameOf(owner: Owner, member: string): string {
  const table = tableOf(owner.getSourceFile());
  return table.names.get(owner)?.get(member) ?? staticConstName(owner.name!.text, member);
}

export function constantNamesWritten(sourceFile: SourceFile, field: string): readonly string[] {
  const dot = field.indexOf('.');
  const base = staticConstName(field.slice(0, dot), emittedMemberName(field.slice(dot + 1)));
  return tableOf(sourceFile).byWritten.get(field) ?? [base];
}

export function showWrittenConstants<T>(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  result: T,
): T {
  for (const [numbered, written] of tableOf(sourceFile).shown) {
    const whole = new RegExp(`(?<![A-Za-z0-9_$])${literally(numbered)}(?![A-Za-z0-9_$])`, 'g');
    diagnostics.forEach((said, i) => {
      diagnostics[i] = { ...said, message: said.message.replace(whole, () => written) };
    });
  }
  return result;
}

export const isConstantName = (sourceFile: SourceFile, name: string): boolean =>
  tableOf(sourceFile).occupied.has(name);
