import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';
import { skipParens } from './paths.js';

const VALUE_TYPE =
  /^(f32|f64|i32|u32|bool|boolean|number|void|vec[234]([iubh]|f64|<\w+>)?|mat[234](x[234])?(f64)?)$/;

interface Declared {
  readonly names: ReadonlySet<string>;
  readonly ofObjects: ReadonlySet<string>;
}

const tables = fileRunTable<Declared>();

function declaredIn(sourceFile: SourceFile): Declared {
  const names = new Set<string>();
  const ofObjects = new Set<string>();
  const written: (readonly [string, string | undefined])[] = [];
  const visit = (n: Node): void => {
    const name = (n as { readonly name?: Node }).name;
    if (name !== undefined && !isPropertyAccessExpression(n)) {
      const text = (name as { readonly text?: string }).text ?? name.getText(sourceFile);
      names.add(text);
      const isWritten = isFunctionDeclaration(n) || isMethodDeclaration(n);
      written.push([text, isWritten ? n.type?.getText(sourceFile) : undefined]);
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  for (const [name, type] of written)
    if (type === undefined || !VALUE_TYPE.test(type) || names.has(type)) ofObjects.add(name);
  return { names, ofObjects };
}

export function mayGiveAnObject(callee: Expression, sourceFile: SourceFile): boolean {
  let declared = tables.get(sourceFile);
  if (declared === undefined) tables.set(sourceFile, (declared = declaredIn(sourceFile)));
  const x = skipParens(callee);
  if (isPropertyAccessExpression(x))
    return declared.ofObjects.has(x.name.text) || !declared.names.has(x.name.text);
  if (!isIdentifier(x)) return true;
  return declared.ofObjects.has(x.text) || (x.text === 'select' && !declared.names.has(x.text));
}
