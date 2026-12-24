import type { SourceFile, TemplateExpression } from 'typescript/ast';

export function consoleRemedy(node: TemplateExpression, sourceFile: SourceFile): string {
  const parts: string[] = [];
  const text = (t: string): void => {
    if (t.trim() !== '') parts.push(JSON.stringify(t.trim()));
  };
  text(node.head.text);
  for (const span of node.templateSpans) {
    parts.push(span.expression.getText(sourceFile));
    text(span.literal.text);
  }
  return parts.join(', ');
}
