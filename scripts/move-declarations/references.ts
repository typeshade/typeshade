import { SyntaxKind } from 'typescript/ast';
import type { Declaration, Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isExportSpecifier,
  isExpressionWithTypeArguments,
  isHeritageClause,
  isIdentifier,
  isImportClause,
  isImportSpecifier,
  isInterfaceDeclaration,
  isNamespaceImport,
  isShorthandPropertyAssignment,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeNode,
  isTypeOnlyExportDeclaration,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { Checker, Symbol } from 'typescript/sync';
import type { Side } from '../move-purity/side-program.js';
import { analyzeSource, type Unit } from '../move-purity/units.js';

export interface Usage {
  value: boolean;
  type: boolean;
}

interface LocalReference {
  readonly from: number;
  readonly to: number;
  readonly name: string;
  readonly typeOnly: boolean;
}

interface ImportReference {
  readonly from: number;
  readonly binding: Declaration;
  readonly typeOnly: boolean;
}

export interface SourceAnalysis {
  readonly path: string;
  readonly source: SourceFile;
  readonly units: readonly Unit[];
  readonly locals: readonly LocalReference[];
  readonly imports: readonly ImportReference[];
}

function isHeritageOfClass(clause: Node): boolean {
  return (
    isHeritageClause(clause) &&
    clause.token === SyntaxKind.ExtendsKeyword &&
    isClassLikeDeclaration(clause.parent)
  );
}

export function isTypePosition(identifier: Identifier): boolean {
  let current: Node = identifier;
  while (current.parent && !isSourceFile(current.parent)) {
    const parent: Node = current.parent;
    if (isExpressionWithTypeArguments(parent)) return !isHeritageOfClass(parent.parent);
    if (isExportSpecifier(parent)) return isTypeOnlyExportDeclaration(parent);
    if (isTypeNode(parent) || isInterfaceDeclaration(parent)) return true;
    if (isTypeAliasDeclaration(parent)) return true;
    current = parent;
  }
  return false;
}

function symbolOf(checker: Checker, identifier: Identifier): Symbol | undefined {
  const parent = identifier.parent;
  if (isShorthandPropertyAssignment(parent) && parent.name === identifier) {
    return checker.getShorthandAssignmentValueSymbol(parent);
  }
  if (isExportSpecifier(parent)) {
    const local = parent.propertyName ?? parent.name;
    return local === identifier ? checker.getExportSpecifierLocalTargetSymbol(parent) : undefined;
  }
  return checker.getSymbolAtLocation(identifier);
}

const isImportBinding = (declaration: Declaration): boolean =>
  isImportSpecifier(declaration) || isImportClause(declaration) || isNamespaceImport(declaration);

function statementOf(declaration: Declaration, source: SourceFile): Node | undefined {
  if (declaration.parent === source) return declaration;
  if (
    isVariableDeclaration(declaration) &&
    isVariableDeclarationList(declaration.parent) &&
    declaration.parent.parent.parent === source
  ) {
    return declaration.parent.parent;
  }
  return undefined;
}

export function analyzeReferences(side: Side, path: string): SourceAnalysis {
  const source = side.sourceOf(path);
  if (source === undefined) throw new Error(`${path} is not in the program`);
  const { units } = analyzeSource(source, path);
  const indexOf = new Map<Node, number>(units.map((unit, index) => [unit.node, index]));
  const locals: LocalReference[] = [];
  const imports: ImportReference[] = [];
  const visit = (node: Node, from: number): void => {
    if (isIdentifier(node)) {
      const symbol = symbolOf(side.checker, node);
      const typeOnly = isTypePosition(node);
      for (const handle of symbol?.declarations ?? []) {
        const declaration = handle.resolve();
        if (declaration === undefined || declaration.getSourceFile() !== source) continue;
        if (isImportBinding(declaration)) {
          imports.push({ from, binding: declaration, typeOnly });
          continue;
        }
        const statement = statementOf(declaration, source);
        const to = statement === undefined ? undefined : indexOf.get(statement);
        if (to !== undefined) locals.push({ from, to, name: node.text, typeOnly });
      }
    }
    node.forEachChild((child) => visit(child, from));
  };
  units.forEach((unit, index) => visit(unit.node, index));
  return { path, source, units, locals, imports };
}
