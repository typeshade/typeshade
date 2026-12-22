import ts from 'typescript';
import type { SourceChange } from '../remedies/contracts.js';
import { declarationOf } from './declaration-of.js';
import { identifiersNamed } from './syntax-lookup.js';

export function declarationChange(
  name: string,
  at: ts.Node,
  type: string,
): SourceChange | undefined {
  let d: ts.VariableDeclaration | ts.PropertyDeclaration | undefined;
  const local = declarationOf(name, at);
  if (local !== undefined && ts.isVariableDeclaration(local)) d = local;
  else if (local === undefined) {
    const fields = identifiersNamed(at.getSourceFile(), name)
      .map((id) => id.parent)
      .filter(
        (p): p is ts.PropertyDeclaration =>
          ts.isPropertyDeclaration(p) &&
          p.name.kind === ts.SyntaxKind.Identifier &&
          (p.name as ts.Identifier).text === name,
      );
    if (fields.length === 1) d = fields[0];
  }
  if (d === undefined) return undefined;
  return { start: d.name.getEnd(), end: d.type?.getEnd() ?? d.name.getEnd(), text: `: ${type}` };
}
