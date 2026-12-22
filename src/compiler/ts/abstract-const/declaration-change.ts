import { SyntaxKind } from 'typescript/ast';
import type { Identifier, Node, PropertyDeclaration, VariableDeclaration } from 'typescript/ast';
import { isPropertyDeclaration, isVariableDeclaration } from 'typescript/ast/is';
import type { SourceChange } from '../remedies/contracts.js';
import { declarationOf } from './declaration-of.js';
import { identifiersNamed } from './syntax-lookup.js';

export function declarationChange(name: string, at: Node, type: string): SourceChange | undefined {
  let d: VariableDeclaration | PropertyDeclaration | undefined;
  const local = declarationOf(name, at);
  if (local !== undefined && isVariableDeclaration(local)) d = local;
  else if (local === undefined) {
    const fields = identifiersNamed(at.getSourceFile(), name)
      .map((id) => id.parent)
      .filter(
        (p): p is PropertyDeclaration =>
          isPropertyDeclaration(p) &&
          p.name.kind === SyntaxKind.Identifier &&
          (p.name as Identifier).text === name,
      );
    if (fields.length === 1) d = fields[0];
  }
  if (d === undefined) return undefined;
  return { start: d.name.getEnd(), end: d.type?.getEnd() ?? d.name.getEnd(), text: `: ${type}` };
}
