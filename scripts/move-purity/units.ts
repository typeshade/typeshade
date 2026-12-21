import { createHash } from 'node:crypto';
import { SyntaxKind } from 'typescript/ast';
import type { BindingName, Modifier, Node, SourceFile, Statement } from 'typescript/ast';
import {
  canHaveModifiers,
  isExportAssignment,
  isExportDeclaration,
  isExpressionStatement,
  isExternalModuleReference,
  isIdentifier,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isNamedExports,
  isStringLiteral,
  isVariableStatement,
} from 'typescript/ast/is';
import { getTrailingCommentRanges } from 'typescript/ast/scanner';
import { textWithoutKnownEdges, LAYER_POLICY_PATH } from './known-edges.js';

export interface Unit {
  readonly hash: string;
  readonly path: string;
  readonly line: number;
  readonly index: number;
  readonly names: readonly string[];
  readonly exported: boolean;
  readonly node: Statement;
  readonly from: number;
  readonly to: number;
}

interface SourceAnalysis {
  readonly units: Unit[];
  readonly directives: string[];
  readonly shebang: string | undefined;
  readonly byNode: Map<Node, Unit>;
}

export const hasByteOrderMark = (text: string): boolean => text.startsWith('\uFEFF');

export const withoutByteOrderMark = (text: string): string =>
  hasByteOrderMark(text) ? text.slice(1) : text;

export const isModuleLink = (statement: Statement): boolean =>
  isImportDeclaration(statement) ||
  (isExportDeclaration(statement) && statement.moduleSpecifier !== undefined) ||
  (isImportEqualsDeclaration(statement) && isExternalModuleReference(statement.moduleReference));

function bindingNames(name: BindingName): string[] {
  if (isIdentifier(name)) return [name.text];
  return name.elements.flatMap((element) =>
    element.name === undefined ? [] : bindingNames(element.name),
  );
}

function declaredNames(statement: Statement): string[] {
  if (isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap((d) => bindingNames(d.name));
  }
  if (isExportDeclaration(statement)) {
    const clause = statement.exportClause;
    return clause && isNamedExports(clause) ? clause.elements.map((e) => e.name.text) : [];
  }
  if (isExportAssignment(statement)) return [statement.isExportEquals ? 'export=' : 'default'];
  const name = 'name' in statement ? (statement.name as Node | undefined) : undefined;
  if (name && (isIdentifier(name) || isStringLiteral(name))) return [name.text];
  return [];
}

function plainExportKeyword(statement: Statement): Modifier | undefined {
  const modifiers = canHaveModifiers(statement) ? statement.getModifiers() : undefined;
  if (modifiers?.some((m) => m.kind === SyntaxKind.DefaultKeyword)) return undefined;
  return modifiers?.find((m) => m.kind === SyntaxKind.ExportKeyword);
}

export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

const directiveOf = (statement: Statement): string | undefined =>
  isExpressionStatement(statement) && isStringLiteral(statement.expression)
    ? statement.expression.text
    : undefined;

function unitOf(
  source: SourceFile,
  path: string,
  statement: Statement,
  from: number,
  to: number,
  index: number,
): Unit {
  const text = source.text;
  const keyword = plainExportKeyword(statement);
  let body =
    (path === LAYER_POLICY_PATH ? textWithoutKnownEdges(source, statement, from, to) : undefined) ??
    text.slice(from, to);
  if (keyword) {
    const keywordStart = keyword.getStart(source);
    let keywordEnd = keyword.end;
    while (/\s/.test(text[keywordEnd] ?? '')) keywordEnd += 1;
    body = text.slice(from, keywordStart) + text.slice(keywordEnd, to);
  }
  const identity = normalizeLineEndings(body)
    .replace(/^(?:[ \t]*\n)+/, '')
    .trimEnd();
  return {
    hash: createHash('sha256').update(identity).digest('hex'),
    path,
    line: source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1,
    index,
    names: declaredNames(statement),
    exported: keyword !== undefined,
    node: statement,
    from,
    to,
  };
}

const analyses = new WeakMap<SourceFile, SourceAnalysis>();

export function analyzeSource(source: SourceFile, path: string): SourceAnalysis {
  const cached = analyses.get(source);
  if (cached) return cached;
  const text = source.text;
  let from = 0;
  let shebang: string | undefined;
  if (text.startsWith('#!', from)) {
    const end = text.indexOf('\n', from);
    const stop = end < 0 ? text.length : end;
    shebang = text.slice(from, stop).replace(/\r$/, '');
    from = stop;
  }
  const units: Unit[] = [];
  const directives: string[] = [];
  const byNode = new Map<Node, Unit>();
  let inPrologue = true;
  for (const statement of source.statements) {
    const directive = inPrologue ? directiveOf(statement) : undefined;
    if (directive === undefined) inPrologue = false;
    else directives.push(directive);
    const trailing = getTrailingCommentRanges(text, statement.end);
    const to = trailing?.length ? trailing[trailing.length - 1]!.end : statement.end;
    if (directive === undefined && !isModuleLink(statement)) {
      const unit = unitOf(source, path, statement, from, to, units.length);
      units.push(unit);
      byNode.set(statement, unit);
    }
    from = to;
  }
  const analysis = { units, directives, shebang, byNode };
  analyses.set(source, analysis);
  return analysis;
}
