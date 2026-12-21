import ts from 'typescript';
import { AMBIENT_LIB_URI } from '../host.js';
import type { CallTarget } from './call-line.js';
import { typeText } from './declared-types.js';
import { declaredForm, formsOf, type Form } from './forms.js';

export type BuiltinSymbol =
  | { readonly kind: 'function' | 'member'; readonly target: CallTarget }
  | { readonly kind: 'constant'; readonly line: string };

const MEMBER_PREFIX = '(method) Math.';

const members = new WeakMap<ts.TypeChecker, Map<ts.Symbol, readonly Form[]>>();

function memberForms(checker: ts.TypeChecker, sourceFile: ts.SourceFile, symbol: ts.Symbol) {
  const known = members.get(checker)?.get(symbol);
  if (known !== undefined) return known;
  const forms = checker
    .getTypeOfSymbolAtLocation(symbol, sourceFile)
    .getCallSignatures()
    .map((s) => declaredForm(checker, symbol.name, s));
  if (!members.has(checker)) members.set(checker, new Map());
  members.get(checker)!.set(symbol, forms);
  return forms;
}

export const isAmbient = (symbol: ts.Symbol): boolean =>
  (symbol.declarations ?? []).length > 0 &&
  symbol.declarations!.every((d) => d.getSourceFile().fileName === AMBIENT_LIB_URI);

const isMathMember = (declaration: ts.Declaration): boolean =>
  (ts.isMethodSignature(declaration) || ts.isPropertySignature(declaration)) &&
  ts.isInterfaceDeclaration(declaration.parent) &&
  declaration.parent.name.text === 'MathObject';

export function builtinSymbolOf(
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
  symbol: ts.Symbol,
): BuiltinSymbol | undefined {
  if (!isAmbient(symbol)) return undefined;
  const declaration = symbol.declarations![0]!;
  if (ts.isFunctionDeclaration(declaration)) {
    const forms = formsOf(checker, sourceFile, symbol.name);
    return forms.length === 0
      ? undefined
      : { kind: 'function', target: { name: symbol.name, prefix: 'function ', forms, rows: true } };
  }
  if (ts.isMethodSignature(declaration) && isMathMember(declaration)) {
    return {
      kind: 'member',
      target: {
        name: symbol.name,
        prefix: MEMBER_PREFIX,
        forms: memberForms(checker, sourceFile, symbol),
        rows: false,
      },
    };
  }
  if (ts.isPropertySignature(declaration) && isMathMember(declaration)) {
    const type = typeText(checker, checker.getTypeOfSymbolAtLocation(symbol, sourceFile));
    return { kind: 'constant', line: `(property) Math.${symbol.name}: ${type}` };
  }
  if (ts.isVariableDeclaration(declaration)) {
    const type = typeText(checker, checker.getTypeOfSymbolAtLocation(symbol, sourceFile));
    return { kind: 'constant', line: `const ${symbol.name}: ${type}` };
  }
  return undefined;
}
