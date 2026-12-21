import { SyntaxKind } from 'typescript/ast';
import type {
  ExportDeclaration,
  Expression,
  ImportDeclaration,
  Node,
  SourceFile,
  StringLiteral,
} from 'typescript/ast';
import {
  isCallExpression,
  isExportDeclaration,
  isImportDeclaration,
  isImportTypeNode,
  isLiteralTypeNode,
  isNamedExports,
  isNamedImports,
  isSourceFile,
  isStringLiteral,
  isTypeOnlyImportDeclaration,
} from 'typescript/ast/is';
import type { Checker } from 'typescript/sync';

export interface ImportEdge {
  from: SourceFile;
  target: SourceFile;
  specifier: string;
  line: number;
  typeOnly: boolean;
  dynamic: boolean;
}

function importIsTypeOnly(node: ImportDeclaration): boolean {
  const clause = node.importClause;
  if (clause === undefined) return false;
  if (isTypeOnlyImportDeclaration(clause)) return true;
  if (clause.name !== undefined) return false;
  const bindings = clause.namedBindings;
  if (bindings === undefined || !isNamedImports(bindings)) return false;
  return bindings.elements.length > 0 && bindings.elements.every((element) => element.isTypeOnly);
}

function exportIsTypeOnly(node: ExportDeclaration): boolean {
  if (node.isTypeOnly) return true;
  const clause = node.exportClause;
  if (clause === undefined || !isNamedExports(clause)) return false;
  return clause.elements.length > 0 && clause.elements.every((element) => element.isTypeOnly);
}

function targetOf(checker: Checker, specifier: Expression): SourceFile | undefined {
  const symbol = checker.getSymbolAtLocation(specifier);
  return symbol?.declarations
    .map((declaration) => declaration.resolve())
    .find((node) => node !== undefined && isSourceFile(node));
}

const lineIn = (source: SourceFile, node: Node): number =>
  source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

function staticEdges(checker: Checker, source: SourceFile): ImportEdge[] {
  const edges: ImportEdge[] = [];
  for (const statement of source.statements) {
    const isImport = isImportDeclaration(statement);
    if (!isImport && !isExportDeclaration(statement)) continue;
    const specifier = statement.moduleSpecifier;
    if (specifier === undefined || !isStringLiteral(specifier)) continue;
    const target = targetOf(checker, specifier);
    if (target === undefined) continue;
    edges.push({
      from: source,
      target,
      specifier: specifier.text,
      line: lineIn(source, statement),
      typeOnly: isImport ? importIsTypeOnly(statement) : exportIsTypeOnly(statement),
      dynamic: false,
    });
  }
  return edges;
}

function dynamicSpecifier(node: Node): { literal: StringLiteral; typeOnly: boolean } | undefined {
  if (isCallExpression(node) && node.expression.kind === SyntaxKind.ImportKeyword) {
    const [argument] = node.arguments;
    return argument !== undefined && isStringLiteral(argument)
      ? { literal: argument, typeOnly: false }
      : undefined;
  }
  if (isImportTypeNode(node) && isLiteralTypeNode(node.argument)) {
    const literal = node.argument.literal;
    return isStringLiteral(literal) ? { literal, typeOnly: true } : undefined;
  }
  return undefined;
}

function dynamicEdges(checker: Checker, source: SourceFile): ImportEdge[] {
  const edges: ImportEdge[] = [];
  const visit = (node: Node): void => {
    const found = dynamicSpecifier(node);
    const target = found === undefined ? undefined : targetOf(checker, found.literal);
    if (found !== undefined && target !== undefined) {
      edges.push({
        from: source,
        target,
        specifier: found.literal.text,
        line: lineIn(source, node),
        typeOnly: found.typeOnly,
        dynamic: true,
      });
    }
    node.forEachChild(visit);
  };
  visit(source);
  return edges;
}

const cache = new WeakMap<SourceFile, ImportEdge[]>();

export function importEdges(checker: Checker, source: SourceFile): ImportEdge[] {
  const cached = cache.get(source);
  if (cached !== undefined) return cached;
  const edges = [...staticEdges(checker, source), ...dynamicEdges(checker, source)];
  cache.set(source, edges);
  return edges;
}

export function edgesByTarget(edges: readonly ImportEdge[]): ImportEdge[] {
  const merged = new Map<SourceFile, ImportEdge>();
  for (const edge of edges) {
    const known = merged.get(edge.target);
    merged.set(
      edge.target,
      known === undefined
        ? edge
        : {
            ...known,
            line: Math.min(known.line, edge.line),
            typeOnly: known.typeOnly && edge.typeOnly,
          },
    );
  }
  return [...merged.values()];
}
