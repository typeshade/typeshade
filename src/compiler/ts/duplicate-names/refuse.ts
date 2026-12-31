// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Identifier, Node, SourceFile, Statement } from 'typescript/ast';
import { isBlock, isCaseOrDefaultClause, isModuleBlock, isSourceFile } from 'typescript/ast/is';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { isLinkedSource } from '../written-context.js';
import { declaredBy, meet, merge, parameterNames, type Declared } from './declared.js';

export interface NameMistake {
  readonly at: Identifier;
  readonly sentence: string;
}

const isStatementList = (
  node: Node,
): node is Node & { readonly statements: readonly Statement[] } =>
  isSourceFile(node) || isModuleBlock(node) || isBlock(node) || isCaseOrDefaultClause(node);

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

export function clashesIn(root: Node): readonly NameMistake[] {
  const found: NameMistake[] = [];
  const visit = (node: Node): void => {
    if (isStatementList(node)) {
      const isTop = isSourceFile(node);
      for (const [later, before] of pairsOf(node.statements, isTop, parameterNames(node)))
        found.push(...clashOf(later, before, isTop));
    }
    node.forEachChild(visit);
  };
  visit(root);
  return found;
}

export function unevenExportsIn(sourceFile: SourceFile): readonly NameMistake[] {
  return pairsOf(sourceFile.statements, true).flatMap(([later, before]) => {
    const other = before.find(
      (d) => d.exported !== later.exported && meet(d.meaning, later.meaning) && merge(d, later),
    );
    if (other === undefined) return [];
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
          `Write "export" on both, or on neither.`,
      },
    ];
  });
}

const alreadySaid = (diagnostics: readonly TsCompilerDiagnostic[], name: string): boolean =>
  diagnostics.some(
    (d) =>
      d.message.includes(`verride "${name}"`) ||
      (d.code === TS_CODES.DUPLICATE_SYMBOL &&
        (d.message.includes(`"${name}"`) || d.message.includes(`.${name}"`))),
  );

export function refuseDuplicateNames(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  refusedNames: ReadonlySet<string> = new Set(),
): void {
  const mistakes = [
    ...clashesIn(sourceFile),
    ...(isLinkedSource(sourceFile) ? [] : unevenExportsIn(sourceFile)),
  ].filter(({ at }) => !refusedNames.has(at.text) && !alreadySaid(diagnostics, at.text));
  for (const { at, sentence } of mistakes)
    diagnostics.push(makeDiagnostic(sourceFile, at, sentence, TS_CODES.DUPLICATE_SYMBOL));
}
