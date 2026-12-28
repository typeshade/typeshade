import { isTypeParameter, type Type } from 'typescript/sync';
import type { Node } from 'typescript/ast';
import { isTypeParameterDeclaration } from 'typescript/ast/is';
import { readViewName } from '../hover/read-view.js';
import type { ProgramView } from '../session/program-view.js';
import { pickLineName } from '../swizzle/swizzle-picks.js';
import { calledText, nameText, signatureText, typeText, writtenText } from './display-text.js';
import { invokingCallOf } from './invoking-call.js';
import { overloadsText, signatureAtCall } from './signature-choice.js';
import type { FunctionLine } from './function-line.js';
import type { Subject } from './subject.js';

function writtenConstraintOf(view: ProgramView, type: Type): string | undefined {
  const declaration = type.getSymbol()?.declarations[0]?.resolve(view.project);
  return declaration !== undefined &&
    isTypeParameterDeclaration(declaration) &&
    declaration.constraint
    ? writtenText(view, declaration.constraint)
    : undefined;
}

function typeWithConstraint(view: ProgramView, type: Type, node: Node): string {
  const text = readViewName(view, type, node) ?? typeText(view, type, node);
  const constraint = isTypeParameter(type) ? writtenConstraintOf(view, type) : undefined;
  return constraint === undefined ? text : `${text} extends ${constraint}`;
}

export function valueLine(
  view: ProgramView,
  subject: Subject,
  word: string,
): FunctionLine & { readonly valueName: string } {
  const { node, symbol } = subject;
  const type = view.checker.getTypeOfSymbolAtLocation(symbol, node);
  const call = invokingCallOf(node);
  const called = call === undefined ? undefined : signatureAtCall(view, call, type);
  const shown =
    call === undefined || called === undefined
      ? typeWithConstraint(view, type, node)
      : `${calledText(subject, call, true) ?? signatureText(view, called.signature, node, true)}${overloadsText(called.all)}`;
  const name =
    subject.aliasName ?? pickLineName(view, node, symbol) ?? nameText(view, symbol, node);
  const valueName = `${word} ${name}`;
  return {
    text: `${valueName}: ${shown}`,
    valueName,
    signature: called?.signature,
  };
}
