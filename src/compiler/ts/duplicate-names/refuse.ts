// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Identifier, Node, SourceFile, Statement } from 'typescript/ast';
import {
  isBlock,
  isCaseBlock,
  isModuleBlock,
  isModuleDeclaration,
  isSourceFile,
} from 'typescript/ast/is';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { declaredNames } from '../link/statements.js';
import { isLinkedSource } from '../written-context.js';
import { declaredBy, meet, merge, parameterNames, type Declared } from './declared.js';

export interface NameMistake {
  readonly at: Identifier;
  readonly sentence: string;
}

function statementsOf(node: Node): readonly Statement[] | undefined {
  if (isSourceFile(node) || isModuleBlock(node) || isBlock(node)) return [...node.statements];
  return isCaseBlock(node) ? [...node.clauses].flatMap((c) => [...c.statements]) : undefined;
}

function pairsOf(
  statements: readonly Statement[],
  isTop: boolean,
  parameters: readonly Declared[] = [],
): readonly (readonly [Declared, readonly Declared[]])[] {
  const byName = new Map<string, Declared[]>();
  const pairs: [Declared, readonly Declared[]][] = [];
  for (const declared of [...parameters, ...statements.flatMap((s) => declaredBy(s, isTop))]) {
    const before = byName.get(declared.name.text) ?? [];
    if (before.length > 0) pairs.push([declared, before]);
    byName.set(declared.name.text, [...before, declared]);
  }
  return pairs;
}

const oneMeaning = (isTop: boolean): string =>
  `one ${isTop ? 'module-scope name' : 'name of a scope'} means one thing.`;

function clashOf(later: Declared, before: readonly Declared[], isTop: boolean): NameMistake[] {
  const first = before.find((d) => meet(d.meaning, later.meaning) && !merge(d, later));
  if (first === undefined) return [];
  const { text } = later.name;
  const twice =
    first.shown === later.shown
      ? `"${text}" is declared twice as ${later.shown}`
      : `"${text}" is declared as ${first.shown} and as ${later.shown}`;
  return [{ at: later.name, sentence: `${twice}; ${oneMeaning(isTop)} Rename one of them.` }];
}

const exportsOfBlock = (declaration: Statement): readonly Declared[] =>
  isModuleDeclaration(declaration) && declaration.body && isModuleBlock(declaration.body)
    ? declaration.body.statements.flatMap((s) => declaredBy(s, false)).filter((d) => d.exported)
    : [];

function clashesOfBlocks(statements: readonly Statement[]): readonly NameMistake[] {
  const blocks = new Map<string, readonly Declared[]>();
  const found: NameMistake[] = [];
  for (const statement of statements) {
    const [namespace] = isModuleDeclaration(statement) ? declaredNames(statement) : [];
    if (namespace === undefined) continue;
    const before = blocks.get(namespace.text) ?? [];
    const own = exportsOfBlock(statement);
    for (const later of own) {
      const same = before.filter((d) => d.name.text === later.name.text);
      found.push(...clashOf(later, same, false));
    }
    blocks.set(namespace.text, [...before, ...own]);
  }
  return found;
}

function clashesIn(sourceFile: SourceFile): readonly NameMistake[] {
  const found: NameMistake[] = [];
  const visit = (node: Node): void => {
    const statements = statementsOf(node);
    if (statements !== undefined) {
      const isTop = isSourceFile(node);
      const pairs = pairsOf(statements, isTop, parameterNames(node));
      for (const [later, before] of pairs) found.push(...clashOf(later, before, isTop));
      if (isTop || isModuleBlock(node)) found.push(...unevenExports(pairs));
      found.push(...clashesOfBlocks(statements));
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return found;
}

function unevenExports(pairs: ReturnType<typeof pairsOf>): readonly NameMistake[] {
  return pairs.flatMap(([later, before]) => {
    const other = before.find(
      (d) => d.exported !== later.exported && meet(d.meaning, later.meaning) && merge(d, later),
    );
    if (other === undefined || other.isDefault || later.isDefault) return [];
    const [open, closed] = later.exported ? [later, other] : [other, later];
    const { text } = later.name;
    const uneven =
      open.shown === closed.shown
        ? `"${text}" is declared twice as ${open.shown}, and only one of them is exported`
        : `"${text}" is exported as ${open.shown} and not as ${closed.shown}`;
    return [
      {
        at: later.name,
        sentence:
          `${uneven}; declarations that share a name are all exported or none is. ` +
          `Export both, or neither.`,
      },
    ];
  });
}

const names = (message: string, name: string): boolean =>
  [`"${name}"`, `.${name}"`, `"${name}<`].some((written) => message.includes(written));

const says = (said: TsCompilerDiagnostic, clash: Clash): boolean =>
  said.fileName === clash.diagnostic.fileName &&
  ((said.code === TS_CODES.DUPLICATE_SYMBOL &&
    (names(said.message, clash.at.text) || covers(said, clash.diagnostic))) ||
    (said.code === TS_CODES.IMPORT && said.message.includes(`"${clash.at.text}"`)) ||
    said.message.includes(`verride "${clash.at.text}"`));

const covers = (outer: TsCompilerDiagnostic, inner: TsCompilerDiagnostic): boolean =>
  outer.start <= inner.start && inner.start + inner.length <= outer.start + outer.length;

export interface Clash {
  readonly at: Identifier;
  readonly diagnostic: TsCompilerDiagnostic;
}

export const clashesOfFile = (
  sourceFile: SourceFile,
  fileName: string,
  more: readonly NameMistake[] = [],
): readonly Clash[] =>
  [...more, ...clashesIn(sourceFile)].map(({ at, sentence }) => ({
    at,
    diagnostic: {
      ...makeDiagnostic(sourceFile, at, sentence, TS_CODES.DUPLICATE_SYMBOL),
      fileName,
    },
  }));

export function sayClashes(clashes: readonly Clash[], diagnostics: TsCompilerDiagnostic[]): void {
  const unsaid = clashes.filter((clash) => !diagnostics.some((said) => says(said, clash)));
  diagnostics.push(...unsaid.map(({ diagnostic }) => diagnostic));
}

export function refuseDuplicateNames(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (isLinkedSource(sourceFile)) return;
  sayClashes(clashesOfFile(sourceFile, sourceFile.fileName), diagnostics);
}
