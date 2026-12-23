import type { CallExpression, SignatureDeclaration } from 'typescript/ast';
import { isDecorator, isFunctionDeclaration, isIdentifier } from 'typescript/ast/is';
import { DECORATOR_NAMES } from '../completions/decorator-names.js';
import { attributeHover } from '../hover/ambient-names.js';
import { ambientDeclarationsOf } from '../hover/ambient-declarations.js';
import { documentationSections } from '../hover/render-name.js';
import { tagsOfDeclaration } from '../hover/tags-of.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeSignatureHelp } from '../types.js';

export function attributeCallName(view: ProgramView, call: CallExpression): string | undefined {
  const callee = call.expression;
  if (!isDecorator(call.parent) || !isIdentifier(callee)) return undefined;
  if (!DECORATOR_NAMES.includes(callee.text)) return undefined;
  const symbol = view.checker.getSymbolAtLocation(callee);
  return symbol !== undefined && ambientDeclarationsOf(view, symbol) !== undefined
    ? callee.text
    : undefined;
}

const takesTheTarget = (declaration: SignatureDeclaration): boolean =>
  declaration.parameters[0]?.name.getText() === 'target';

export function attributeSignatureHelp(
  view: ProgramView,
  call: CallExpression,
  name: string,
  argumentIndex: number,
): TypeshadeSignatureHelp | undefined {
  const symbol = view.checker.getSymbolAtLocation(call.expression);
  const written = (symbol === undefined ? [] : (ambientDeclarationsOf(view, symbol) ?? []))
    .filter(isFunctionDeclaration)
    .find((declaration) => !takesTheTarget(declaration));
  if (written === undefined) return undefined;
  const tags = tagsOfDeclaration(written);
  const parameters = written.parameters.map((p) => ({
    label: `${p.name.getText()}${p.questionToken === undefined ? '' : '?'}`,
    documentation: tags.find((t) => t.name === 'param' && t.parameter === p.name.getText())?.text,
  }));
  return {
    signatures: [
      {
        label: `@${name}(${parameters.map((p) => p.label).join(', ')})`,
        documentation: documentationSections(attributeHover(name)),
        parameters,
      },
    ],
    activeSignature: 0,
    activeParameter: Math.min(argumentIndex, parameters.length - 1),
  };
}
