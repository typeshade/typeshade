import type { Declaration, TypeNode } from 'typescript/ast';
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
import { ambientLibraryOf, memoised, writtenText, type AmbientLibrary } from './ambient-library.js';
import type { CallTarget } from './call-line.js';
import { tidyTypeText } from './declared-types.js';
import { declaredForm, formsOf, type Form } from './forms.js';

export type BuiltinSymbol =
  | { readonly kind: 'function' | 'member'; readonly target: CallTarget }
  | { readonly kind: 'constant'; readonly line: string; readonly declaration: Declaration };

const MEMBER_PREFIX = '(method) Math.';

const memberForms = (library: AmbientLibrary, name: string): readonly Form[] =>
  memoised(library, `members:${name}`, () =>
    (library.mathMethods.get(name) ?? []).map((d) => declaredForm(library, name, d)),
  );

const isMathMember = (declaration: Declaration): boolean =>
  (isMethodSignatureDeclaration(declaration) || isPropertySignatureDeclaration(declaration)) &&
  isInterfaceDeclaration(declaration.parent) &&
  declaration.parent.name.text === 'MathObject';

const CONSTRUCT_ONLY = /^\{ new (<[^>]*>)?\((.*)\): (.*); \}$/;

function constructorTypeText(text: string): string {
  const only = CONSTRUCT_ONLY.exec(text);
  if (only === null) return text;
  const parameters = only[2]!
    .split(', ')
    .map((p) => (/^\w+\?: /.test(p) ? `${p} | undefined` : p))
    .join(', ');
  return `new ${only[1] ?? ''}(${parameters}) => ${only[3]!}`;
}

function constantTypeText(name: string, type: TypeNode | undefined): string {
  if (type === undefined) return 'any';
  const written = writtenText(type);
  return written === 'unique symbol'
    ? `typeof ${name}`
    : tidyTypeText(constructorTypeText(written));
}

export function builtinSymbolOf(
  view: ProgramView,
  symbol: Symbol,
  declarations: readonly Declaration[] | undefined = ambientDeclarationsOf(view, symbol),
): BuiltinSymbol | undefined {
  const declaration = declarations?.[0];
  if (declaration === undefined) return undefined;
  const library = ambientLibraryOf(declaration.getSourceFile());
  const name = symbol.name;
  if (isFunctionDeclaration(declaration)) {
    const forms = formsOf(library, name);
    return forms.length === 0
      ? undefined
      : { kind: 'function', target: { name, prefix: 'function ', forms, rows: true, library } };
  }
  if (isMethodSignatureDeclaration(declaration) && isMathMember(declaration)) {
    return {
      kind: 'member',
      target: {
        name,
        prefix: MEMBER_PREFIX,
        forms: memberForms(library, name),
        rows: false,
        library,
      },
    };
  }
  if (isPropertySignatureDeclaration(declaration) && isMathMember(declaration)) {
    return {
      kind: 'constant',
      line: `(property) Math.${name}: ${constantTypeText(name, declaration.type)}`,
      declaration,
    };
  }
  if (isVariableDeclaration(declaration)) {
    return {
      kind: 'constant',
      line: `const ${name}: ${constantTypeText(name, declaration.type)}`,
      declaration,
    };
  }
  return undefined;
}
