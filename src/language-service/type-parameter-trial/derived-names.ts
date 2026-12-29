import type { Identifier, Node, SourceFile, TypeNode } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isParameterDeclaration,
  isPropertyDeclaration,
  isShorthandPropertyAssignment,
  isTypeParameterDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { Checker, Symbol } from 'typescript/sync';
import type { NumericMembers } from './numeric-members.js';
import type { ProjectedSpans } from './trial-text.js';

const declarationKey = (symbol: Symbol | undefined): string | undefined => {
  const declared = symbol?.declarations[0];
  return declared && `${declared.sourceFileId}#${String(declared.index)}`;
};

function identifiersIn(node: Node, found: Identifier[] = []): Identifier[] {
  if (isIdentifier(node)) found.push(node);
  node.forEachChild((child) => void identifiersIn(child, found));
  return found;
}

export interface CheckedText {
  readonly sourceFile: SourceFile;
  readonly projected: ProjectedSpans;
}

export class DerivedNames {
  private readonly declared = new Map<Node, string | undefined>();
  private readonly derived = new Set<string>();

  constructor(
    private readonly checker: Checker,
    private readonly checked: CheckedText,
    private readonly members: NumericMembers,
    owner: Node,
  ) {
    const names = identifiersIn(owner);
    const symbols = checker.getSymbolAtLocation(names);
    names.forEach((name, index) => this.declared.set(name, declarationKey(symbols[index])));
    this.visit(owner);
  }

  areReadIn(node: Node): boolean {
    return identifiersIn(node).some((name) => {
      const key = this.keyOfRead(name);
      return key !== undefined && this.derived.has(key);
    });
  }

  private keyOfRead(name: Identifier): string | undefined {
    const { parent } = name;
    return isShorthandPropertyAssignment(parent)
      ? declarationKey(this.checker.getShorthandAssignmentValueSymbol(parent))
      : this.declared.get(name);
  }

  private isDerived({
    type,
    initializer,
  }: {
    readonly type?: TypeNode;
    readonly initializer?: Node;
  }): boolean {
    if (type !== undefined && this.areReadIn(type)) return true;
    if (initializer !== undefined) return this.areReadIn(initializer);
    return type === undefined || this.isInferred(type);
  }

  private isInferred(type: TypeNode): boolean {
    const colon = this.checked.sourceFile.text.lastIndexOf(':', type.getStart());
    return this.checked.projected?.starts.includes(colon) === true;
  }

  private visit(node: Node): void {
    if (isTypeParameterDeclaration(node)) {
      if (this.members.of(node) !== undefined) this.add(node.name);
    } else if (
      isVariableDeclaration(node) ||
      isParameterDeclaration(node) ||
      isPropertyDeclaration(node) ||
      isFunctionDeclaration(node) ||
      isMethodDeclaration(node) ||
      isGetAccessorDeclaration(node)
    ) {
      if (node.name !== undefined && this.isDerived(node)) this.add(node.name);
    }
    node.forEachChild((child) => this.visit(child));
  }

  private add(name: Node): void {
    for (const each of identifiersIn(name)) {
      const key = this.declared.get(each);
      if (key !== undefined) this.derived.add(key);
    }
  }
}
