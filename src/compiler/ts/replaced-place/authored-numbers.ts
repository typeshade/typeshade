import { SyntaxKind, type Node } from 'typescript/ast';
import { isNumericLiteral } from 'typescript/ast/is';
import { createScanner } from 'typescript/ast/scanner';

function numbersOf(node: Node, found: string[]): string[] {
  if (isNumericLiteral(node)) found.push(node.getText());
  node.forEachChild((child) => {
    numbersOf(child, found);
  });
  return found;
}

export function withAuthoredNumbers(printed: string, node: Node): string {
  const authored = numbersOf(node, []);
  const scanner = createScanner(true);
  scanner.setText(printed);
  let text = '';
  let end = 0;
  for (let kind = scanner.scan(); kind !== SyntaxKind.EndOfFile; kind = scanner.scan()) {
    if (kind !== SyntaxKind.NumericLiteral) continue;
    const number = authored.shift();
    if (number === undefined) return printed;
    text += printed.slice(end, scanner.getTokenStart()) + number;
    end = scanner.getTokenEnd();
  }
  return authored.length === 0 ? text + printed.slice(end) : printed;
}
