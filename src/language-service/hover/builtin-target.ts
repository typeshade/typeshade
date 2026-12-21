import type { Declaration, SourceFile } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isInterfaceDeclaration,
  isMethodSignatureDeclaration,
  isPropertySignatureDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import { ambientDeclarationsOf } from './ambient-declarations.js';
import type { CallTarget } from './call-line.js';
import { typeText } from './declared-types.js';
import { declaredForm, formsOf, type Form } from './forms.js';

export type BuiltinSymbol =
  | { readonly kind: 'function' | 'member'; readonly target: CallTarget }
  | { readonly kind: 'constant'; readonly line: string };

const MEMBER_PREFIX = '(method) Math.';

const members = new WeakMap<object, Map<string, readonly Form[]>>();

function memberForms(view: ProgramView, sourceFile: SourceFile, symbol: Symbol) {
  const known = members.get(view.checker)?.get(symbol.name);
  if (known !== undefined) return known;
  const forms = view.checker
    .getTypeOfSymbolAtLocation(symbol, sourceFile)
    .getCallSignatures()
    .map((s) => declaredForm(view, symbol.name, s));
  if (!members.has(view.checker)) members.set(view.checker, new Map());
  members.get(view.checker)!.set(symbol.name, forms);
  return forms;
}

const isMathMember = (declaration: Declaration): boolean =>
  (isMethodSignatureDeclaration(declaration) || isPropertySignatureDeclaration(declaration)) &&
  isInterfaceDeclaration(declaration.parent) &&
  declaration.parent.name.text === 'MathObject';

export function builtinSymbolOf(
  view: ProgramView,
  sourceFile: SourceFile,
  symbol: Symbol,
  declarations: readonly Declaration[] | undefined = ambientDeclarationsOf(view, symbol),
): BuiltinSymbol | undefined {
  const declaration = declarations?.[0];
  if (declaration === undefined) return undefined;
  if (isFunctionDeclaration(declaration)) {
    const forms = formsOf(view, sourceFile, symbol.name, symbol);
    return forms.length === 0
      ? undefined
      : { kind: 'function', target: { name: symbol.name, prefix: 'function ', forms, rows: true } };
  }
  if (isMethodSignatureDeclaration(declaration) && isMathMember(declaration)) {
    return {
      kind: 'member',
      target: {
        name: symbol.name,
        prefix: MEMBER_PREFIX,
        forms: memberForms(view, sourceFile, symbol),
        rows: false,
      },
    };
  }
  const type = () => typeText(view, view.checker.getTypeOfSymbolAtLocation(symbol, sourceFile));
  if (isPropertySignatureDeclaration(declaration) && isMathMember(declaration)) {
    return { kind: 'constant', line: `(property) Math.${symbol.name}: ${type()}` };
  }
  if (isVariableDeclaration(declaration)) {
    return { kind: 'constant', line: `const ${symbol.name}: ${type()}` };
  }
  return undefined;
}
