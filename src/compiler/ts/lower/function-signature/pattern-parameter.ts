import type {
  BindingName,
  Identifier,
  Node,
  ParameterDeclaration,
  SourceFile,
} from 'typescript/ast';
import type { SignatureDeclaration } from 'typescript/ast';
import {
  isIdentifier,
  isParameterPropertyDeclaration,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { authoredParamName } from '../authored-param-name.js';
import { identifiersNamed } from '../../abstract-const/syntax-lookup.js';
import { patternSpelling } from '../../syntax/pattern-spelling.js';

const SHOWN = Symbol('typeshade.destructuredParameter');

type Named = { readonly name: string; [SHOWN]?: string };

export const shownParamName = (param: { readonly name: string }): string =>
  (param as Named)[SHOWN] ?? authoredParamName(param);

export function markPatternParam(param: { readonly name: string }, p: ParameterDeclaration): void {
  if (!isIdentifier(p.name)) (param as Named)[SHOWN] = patternText(p.name, p.getSourceFile());
}

export const patternText = (name: BindingName, sourceFile: SourceFile): string =>
  patternSpelling(name, (node) => node.getText(sourceFile));

export function paramNameOf(p: ParameterDeclaration, sourceFile: SourceFile): string {
  if (isIdentifier(p.name)) return p.name.text;
  let name = `arg${String((p.parent as SignatureDeclaration).parameters.indexOf(p))}`;
  while (identifiersNamed(sourceFile, name).length > 0) name += '_';
  return name;
}

function statementOf(node: Node): Node {
  let at = node;
  while (!isSourceFile(at.parent)) at = at.parent;
  return at;
}

function declaresAtTop(id: Identifier): boolean {
  const declaration = id.parent;
  if ((declaration as { readonly name?: Node }).name !== id) return false;
  if (isSourceFile(declaration.parent)) return true;
  return isVariableDeclaration(declaration) && isSourceFile(declaration.parent.parent.parent);
}

export function freeName(
  p: ParameterDeclaration,
  sourceFile: SourceFile,
  base: string,
  skipped = 0,
): string {
  const around = statementOf(p);
  const taken = (name: string): boolean =>
    identifiersNamed(sourceFile, name).some(
      (id) => (id.pos >= around.pos && id.end <= around.end) || declaresAtTop(id),
    );
  let wanted = skipped;
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base}${String(n)}`;
    if (!taken(name) && wanted-- === 0) return name;
  }
}

export function suggestedName(p: ParameterDeclaration, sourceFile: SourceFile): string {
  const patterns = (p.parent as SignatureDeclaration).parameters.filter(
    (q) => !isIdentifier(q.name),
  );
  return freeName(p, sourceFile, 'p', Math.max(0, patterns.indexOf(p)));
}

export function bodyForm(
  p: ParameterDeclaration,
  sourceFile: SourceFile,
  { mark = '', inferred = false } = {},
): string {
  const name = suggestedName(p, sourceFile);
  const read = `let ${patternText(p.name, sourceFile)} = ${name};`;
  if (p.type !== undefined)
    return (
      `Name the parameter, "${name}${mark}: ${p.type.getText(sourceFile)}", and destructure ` +
      `it in the body: ${read}`
    );
  const typed = inferred ? '' : ', give it its type,';
  return `Name the parameter "${name}"${typed} and destructure it in the body: ${read}`;
}

export function unsupportedPatternSentence(
  p: ParameterDeclaration,
  sourceFile: SourceFile,
  isEntry: boolean,
): string | undefined {
  if (isIdentifier(p.name)) return undefined;
  const shown = `"${patternText(p.name, sourceFile)}"`;
  if (isEntry)
    return (
      `An entry's parameters come from the pipeline, and a destructured one, ${shown}, is not ` +
      `supported yet. ${bodyForm(p, sourceFile)}`
    );
  if (isParameterPropertyDeclaration(p, p.parent))
    return `A parameter property cannot be destructured (TypeScript's TS1187): ${shown}.`;
  const name = suggestedName(p, sourceFile);
  const read = `let ${patternText(p.name, sourceFile)} = ${name};`;
  const type = p.type?.getText(sourceFile);
  if (p.questionToken !== undefined) {
    const written = type === undefined ? 'give it its type' : `"${name}?: ${type}"`;
    return (
      `A destructured parameter that is optional, ${shown}, is not supported yet. Name the ` +
      `parameter, ${written}, test it with "if (${name} !== undefined)", and destructure it ` +
      `there: ${read}`
    );
  }
  if (p.initializer !== undefined)
    return (
      `A destructured parameter with a default, ${shown}, is not supported yet. Name the ` +
      `parameter "${name}", keep its type and default, and destructure it in the body: ${read}`
    );
  return undefined;
}
