import type {
  Decorator,
  FunctionDeclaration,
  ModifierLike,
  Node,
  SourceFile,
} from 'typescript/ast';
import { canHaveDecorators, isDecorator } from 'typescript/ast/is';

function decoratorsOf(node: Node): readonly Decorator[] {
  if (canHaveDecorators(node)) return node.modifiers?.filter(isDecorator) ?? [];
  const modifiers = (node as { modifiers?: readonly ModifierLike[] }).modifiers ?? [];
  return modifiers.filter(isDecorator);
}

export function stageOf(node: FunctionDeclaration, sourceFile: SourceFile): string | undefined {
  for (const decorator of decoratorsOf(node)) {
    const text = decorator.getText(sourceFile);
    if (/^@vertex\b/.test(text)) return 'vertex';
    if (/^@fragment\b/.test(text)) return 'fragment';
    if (/^@compute\b/.test(text)) return 'compute';
  }
  return undefined;
}
