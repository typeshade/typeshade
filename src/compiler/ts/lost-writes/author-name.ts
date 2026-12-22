import ts from 'typescript';

const inClass = (declaration: ts.Node, name: string): string => {
  const holder = declaration.parent;
  return ts.isClassLike(holder) && holder.name !== undefined ? `${holder.name.text}.${name}` : name;
};

function declaredName(node: ts.Node): string | undefined {
  if (!ts.isFunctionLike(node)) return undefined;
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
    const holder = node.parent;
    return ts.isVariableDeclaration(holder) ||
      ts.isPropertyDeclaration(holder) ||
      ts.isPropertyAssignment(holder)
      ? inClass(holder, holder.name.getText())
      : (node as ts.FunctionExpression).name?.text;
  }
  if (ts.isConstructorDeclaration(node)) return inClass(node, 'constructor');
  const name = (node as ts.NamedDeclaration).name;
  return name === undefined ? undefined : inClass(node, name.getText());
}

export function authorNameOf(node: ts.Node | undefined): string | undefined {
  for (let n = node; n !== undefined; n = n.parent) {
    const name = declaredName(n);
    if (name !== undefined) return name;
  }
  return undefined;
}

export function innermostAt(sourceFile: ts.SourceFile, position: number): ts.Node {
  const down = (node: ts.Node): ts.Node =>
    ts.forEachChild(node, (child) =>
      child.getStart(sourceFile) <= position && position < child.end ? down(child) : undefined,
    ) ?? node;
  return down(sourceFile);
}

export function calledBy(node: ts.Node | undefined): string | undefined {
  const name = authorNameOf(node);
  const parts = name?.split('.');
  return parts?.at(-1) === 'constructor' ? parts.at(-2) : parts?.at(-1);
}
