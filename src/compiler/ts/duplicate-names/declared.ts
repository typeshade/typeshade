// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Identifier, Node, Statement } from 'typescript/ast';
import {
  isBlock,
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionLike,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isParameterDeclaration,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { boundNames, declaredNames, fixedNameOf, hasModifier } from '../link/statements.js';
import type { FixedName } from '../link/types.js';

type Kind = 'variable' | 'function' | 'class' | 'enum' | 'namespace' | 'interface' | 'alias';

export interface Meaning {
  readonly value: boolean;
  readonly type: boolean;
}

export interface Declared {
  readonly name: Identifier;
  readonly kind: Kind;
  readonly shown: string;
  readonly meaning: Meaning;
  readonly exported: boolean;
  readonly ambient: boolean;
  readonly isDefault: boolean;
  readonly hasBody: boolean;
}

function holdsValue(node: Node): boolean {
  if (isInterfaceDeclaration(node) || isTypeAliasDeclaration(node)) return false;
  if (!isModuleDeclaration(node)) return true;
  const { body } = node;
  if (body === undefined) return true;
  return isModuleBlock(body) ? body.statements.some(holdsValue) : holdsValue(body);
}

export const meaningOf = (declaration: Node): Meaning => ({
  value: holdsValue(declaration),
  type:
    isClassDeclaration(declaration) ||
    isEnumDeclaration(declaration) ||
    isInterfaceDeclaration(declaration) ||
    isTypeAliasDeclaration(declaration),
});

function kindOf(statement: Statement, isTop: boolean): readonly [Kind, string] | undefined {
  if (isFunctionDeclaration(statement)) return ['function', 'a function'];
  if (isClassDeclaration(statement)) return ['class', 'a class'];
  if (isEnumDeclaration(statement)) return ['enum', 'an enum'];
  if (isModuleDeclaration(statement)) return ['namespace', 'a namespace'];
  if (isInterfaceDeclaration(statement)) return ['interface', 'an interface'];
  if (isTypeAliasDeclaration(statement)) return ['alias', 'a type alias'];
  if (!isVariableStatement(statement)) return undefined;
  const { flags } = statement.declarationList;
  if ((flags & NodeFlags.BlockScoped) === 0) return undefined;
  const isConst = (flags & NodeFlags.Const) !== 0;
  if (!isTop) return ['variable', isConst ? 'a const' : 'a variable'];
  return ['variable', isConst ? 'a module const' : 'a module variable'];
}

const SHOWN: Readonly<Partial<Record<FixedName, string>>> = {
  binding: 'a resource',
  override: 'an override',
  'host global': 'a global the host supplies',
};

function shownAs(statement: Statement, name: Identifier, kind: string): string {
  const fixed = isVariableStatement(statement) ? fixedNameOf(statement, name) : undefined;
  return (fixed && SHOWN[fixed]) ?? kind;
}

export function declaredBy(statement: Statement, isTop: boolean): readonly Declared[] {
  const kind = kindOf(statement, isTop);
  if (kind === undefined) return [];
  const common = {
    kind: kind[0],
    meaning: meaningOf(statement),
    exported: hasModifier(statement, SyntaxKind.ExportKeyword),
    ambient: hasModifier(statement, SyntaxKind.DeclareKeyword),
    isDefault: hasModifier(statement, SyntaxKind.DefaultKeyword),
    hasBody: isFunctionDeclaration(statement) && statement.body !== undefined,
  };
  return declaredNames(statement).map((name) => ({
    name,
    shown: isTop ? shownAs(statement, name, kind[1]) : kind[1],
    ...common,
  }));
}

export const parameterNames = (list: Node): readonly Declared[] =>
  isBlock(list) && isFunctionLike(list.parent)
    ? list.parent.parameters.filter(isParameterDeclaration).flatMap(({ name }) =>
        boundNames(name).map((id) => ({
          name: id,
          kind: 'variable' as const,
          shown: 'a parameter',
          meaning: { value: true, type: false },
          exported: false,
          ambient: false,
          isDefault: false,
          hasBody: false,
        })),
      )
    : [];

const MERGED: ReadonlySet<string> = new Set([
  'function function',
  'function namespace',
  'class namespace',
  'enum namespace',
  'namespace namespace',
  'enum enum',
  'interface interface',
  'class interface',
]);

export const meet = (a: Meaning, b: Meaning): boolean => (a.value && b.value) || (a.type && b.type);

export function merge(a: Declared, b: Declared): boolean {
  if (a.hasBody && b.hasBody) return false;
  const kinds = [a.kind, b.kind].sort().join(' ');
  return MERGED.has(kinds) || (kinds === 'class function' && (a.ambient || b.ambient));
}
