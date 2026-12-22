import type {
  FunctionDeclaration,
  MethodSignatureDeclaration,
  Node,
  PropertySignatureDeclaration,
  SourceFile,
  TypeAliasDeclaration,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isFunctionDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isMethodSignatureDeclaration,
  isPropertySignatureDeclaration,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { doubleQuoted } from '../quick-info/printed-text.js';

export interface AmbientLibrary {
  readonly functions: ReadonlyMap<string, readonly FunctionDeclaration[]>;
  readonly mathMethods: ReadonlyMap<string, readonly MethodSignatureDeclaration[]>;
  readonly mathProperties: ReadonlyMap<string, PropertySignatureDeclaration>;
  readonly constants: ReadonlyMap<string, VariableDeclaration>;
  readonly aliases: ReadonlyMap<string, TypeAliasDeclaration>;
  readonly memo: Map<string, unknown>;
}

let indexed: { readonly text: string; readonly library: AmbientLibrary } | undefined;
const byFile = new WeakMap<SourceFile, AmbientLibrary>();

function push<T>(map: Map<string, T[]>, name: string, value: T): void {
  const list = map.get(name);
  if (list === undefined) map.set(name, [value]);
  else list.push(value);
}

function indexOf(file: SourceFile): AmbientLibrary {
  const functions = new Map<string, FunctionDeclaration[]>();
  const mathMethods = new Map<string, MethodSignatureDeclaration[]>();
  const mathProperties = new Map<string, PropertySignatureDeclaration>();
  const constants = new Map<string, VariableDeclaration>();
  const aliases = new Map<string, TypeAliasDeclaration>();
  for (const statement of file.statements) {
    if (isFunctionDeclaration(statement) && statement.name !== undefined) {
      push(functions, statement.name.text, statement);
    } else if (isTypeAliasDeclaration(statement)) {
      aliases.set(statement.name.text, statement);
    } else if (isVariableStatement(statement)) {
      for (const d of statement.declarationList.declarations) {
        if (isIdentifier(d.name)) constants.set(d.name.text, d);
      }
    } else if (isInterfaceDeclaration(statement) && statement.name.text === 'MathObject') {
      for (const member of statement.members) {
        if (isMethodSignatureDeclaration(member) && isIdentifier(member.name)) {
          push(mathMethods, member.name.text, member);
        } else if (isPropertySignatureDeclaration(member) && isIdentifier(member.name)) {
          mathProperties.set(member.name.text, member);
        }
      }
    }
  }
  return { functions, mathMethods, mathProperties, constants, aliases, memo: new Map() };
}

export function ambientLibraryOf(file: SourceFile): AmbientLibrary {
  const known = byFile.get(file);
  if (known !== undefined) return known;
  if (indexed?.text !== file.text) indexed = { text: file.text, library: indexOf(file) };
  byFile.set(file, indexed.library);
  return indexed.library;
}

export function memoised<T>(library: AmbientLibrary, key: string, make: () => T): T {
  if (library.memo.has(key)) return library.memo.get(key) as T;
  const made = make();
  library.memo.set(key, made);
  return made;
}

export const writtenText = (node: Node): string =>
  doubleQuoted(node.getText().replace(/\s+/g, ' ').trim()).replace(/([^\s;{])\s*\}/g, '$1; }');

export const sameNode = (a: Node | undefined, b: Node | undefined): boolean =>
  a !== undefined && b !== undefined && a.pos === b.pos && a.end === b.end && a.kind === b.kind;
