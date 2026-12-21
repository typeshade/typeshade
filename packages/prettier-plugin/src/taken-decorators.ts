import ts from 'typescript';

function isClassPart(node: ts.Node): boolean {
  return ts.isClassLike(node) || (ts.isClassElement(node) && ts.isClassLike(node.parent));
}

function stockPrettierPrints(decorator: ts.Decorator): boolean {
  const owner = decorator.parent;
  return isClassPart(owner) || (ts.isParameter(owner) && isClassPart(owner.parent));
}

export function takenDecorators(text: string): ts.Decorator[] {
  const sourceFile = ts.createSourceFile(
    'file.shade.ts',
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const taken: ts.Decorator[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isDecorator(node) && !stockPrettierPrints(node)) taken.push(node);
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return taken;
}

export function blankOut(text: string, start: number, end: number): string {
  return text.slice(0, start) + text.slice(start, end).replace(/[^\r\n]/g, ' ') + text.slice(end);
}

export function blankDecorators(text: string, decorators: readonly ts.Decorator[]): string {
  return decorators.reduce((blanked, d) => blankOut(blanked, d.getStart(), d.end), text);
}
