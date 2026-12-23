import { hasNoWrittenResult } from '../abstract-const.js';
import { NodeFlags } from 'typescript/ast';
import type { Identifier, Node, SourceFile, VariableDeclaration } from 'typescript/ast';
import {
  isArrowFunction,
  isClassDeclaration,
  isConstructorDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isIdentifier,
  isMethodDeclaration,
  isModuleDeclaration,
  isSourceFile,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { CollectedStruct } from '../struct-model.js';
import { TS_CODES } from '../codes.js';
import { spanOf } from '../span.js';
import { takesWidthCopies } from '../implicit-parameters.js';
import { isAsyncOrGenerator } from '../semantic/async-generator.js';
import { recordLocalFunction, recordNamespaceFunction } from '../namespaces.js';
import { parseReturnType } from './function-signature.js';
import { parseParams } from './function-signature/parameters.js';
import { declarationOf, functionAround } from './closures.js';
import { functionParams, functionTypeOf } from './function-types.js';
import { isGenericSignature } from './function/typed-copies.js';
import { markLocalDefaults, recordParamDefaults } from './param-defaults.js';
import {
  declaresFunction,
  localFunctionOf,
  push,
  type LocalFunctionDecl,
  type LocalFunction,
} from './local-functions/model.js';

export { aliasAt, bindLocal } from './local-functions/block-names.js';

function typedConstSentence(local: string, decl: Node, type: string): string {
  if (functionAround(decl) === undefined) {
    return (
      `"${local}" is a function; its types are written on its own parameters and after ` +
      `them, not as a type on the const.`
    );
  }
  return functionTypeOf((decl as VariableDeclaration).type) === undefined
    ? `"${local}" holds a function, and "${type}" is no function type: write one on the ` +
        `const, such as "(a: f32) => f32", or leave the type off.`
    : `"${local}" calls itself, and a const written with a function type holds a value that ` +
        `cannot read itself yet (change 0162): leave the type off the const and write the ` +
        `types on the function.`;
}

export function namesLocalFunction(id: Identifier): boolean {
  const declared = declarationOf(id);
  return (
    declared !== undefined && functionAround(declared) !== undefined && declaresFunction(declared)
  );
}

export const localFnName = (owner: string, local: string): string =>
  owner === '' ? local : `${owner}_${local}`;

export function declaredInFunction(decl: Node): boolean {
  for (let at: Node | undefined = decl.parent; at !== undefined; at = at.parent) {
    if (isModuleDeclaration(at) || isSourceFile(at)) return false;
    if (isFunctionLike(at)) return true;
  }
  return false;
}

export interface LocalNames {
  readonly refused: Set<string>;
  readonly isTaken: (name: string) => boolean;
}

export function collectLocalFunctions(
  decls: readonly LocalFunctionDecl[],
  ownerName: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[],
  names: LocalNames,
): LocalFunction[] {
  const out: LocalFunction[] = [];
  const taken = new Set<string>();
  for (const decl of decls) {
    const node = localFunctionOf(decl);
    if (!node) continue;
    if (decl.name === undefined || !isIdentifier(decl.name)) continue;
    const local = decl.name.text;
    const shown = ownerName === '' ? local : `${local}" in "${ownerName}`;
    const name = unusedName(
      localFnName(ownerName, local),
      taken,
      declaredInFunction(decl) ? names.isTaken : () => false,
    );
    const refuse = (): void => {
      names.refused.add(name);
    };
    if (isVariableDeclaration(decl) && isVar(decl)) {
      refuse();
      continue;
    }
    if (isVariableDeclaration(decl) && !isConst(decl)) {
      push(
        diagnostics,
        sourceFile,
        decl,
        `"${local}" is a function, so it is declared with const; a "let" would let the name ` +
          `point at another one, which no shader value does.`,
        TS_CODES.FUNCTION_SHAPE,
      );
      refuse();
      continue;
    }
    if (isVariableDeclaration(decl) && decl.type) {
      push(
        diagnostics,
        sourceFile,
        decl.type,
        typedConstSentence(local, decl, decl.type.getText(sourceFile)),
        TS_CODES.FUNCTION_SHAPE,
      );
      refuse();
      continue;
    }
    if (isAsyncOrGenerator(node)) {
      refuse();
      continue;
    }
    const fnAt = functionParams(node);
    const params = parseParams(
      node.parameters.filter((_, i) => !fnAt.has(i)),
      sourceFile,
      diagnostics,
      structs,
      undefined,
      { owner: shown, references: true },
    );
    if (!params) {
      refuse();
      continue;
    }
    const infers = hasNoWrittenResult(node, sourceFile);
    const ret = parseReturnType(
      infers ? undefined : node.type,
      sourceFile,
      diagnostics,
      structs,
      undefined,
    );
    if (!ret) {
      refuse();
      continue;
    }
    const stub: FuncDecl = { name, params, ret, body: [] };
    (stub as { span?: unknown }).span = spanOf(sourceFile, node);
    (stub as { nameSpan?: unknown }).nameSpan = spanOf(sourceFile, decl.name);
    if (declaredInFunction(decl)) recordLocalFunction(stub, local);
    else recordNamespaceFunction(stub, decl);
    if (fnAt.size === 0) recordParamDefaults(stub, node.parameters, 0, takesWidthCopies(node));
    if (declaredInFunction(decl)) markLocalDefaults(stub);
    out.push({
      node,
      stub,
      localName: local,
      ownerName,
      decl,
      infers,
      ...(fnAt.size > 0 || takesWidthCopies(node) || isGenericSignature(node)
        ? { takesFunctions: fnAt }
        : {}),
    });
  }
  return out;
}

function ownsItsBody(n: Node): boolean {
  return (
    isArrowFunction(n) ||
    isFunctionExpression(n) ||
    isFunctionDeclaration(n) ||
    isMethodDeclaration(n) ||
    isConstructorDeclaration(n) ||
    isModuleDeclaration(n) ||
    isClassDeclaration(n)
  );
}

export function declarationsIn(body: Node): LocalFunctionDecl[] {
  const out: LocalFunctionDecl[] = [];
  const walk = (n: Node): void => {
    if (isFunctionDeclaration(n)) {
      out.push(n);
      return;
    }
    if (ownsItsBody(n)) return;
    if (isVariableDeclaration(n)) out.push(n);
    n.forEachChild(walk);
  };
  body.forEachChild(walk);
  return out;
}

function unusedName(base: string, taken: Set<string>, isTaken: (name: string) => boolean): string {
  let name = base;
  for (let n = 1; taken.has(name) || isTaken(name); n++) name = `${base}_${String(n)}`;
  taken.add(name);
  return name;
}

function isVar(decl: VariableDeclaration): boolean {
  const list = decl.parent;
  return isVariableDeclarationList(list) && (list.flags & (NodeFlags.Const | NodeFlags.Let)) === 0;
}

function isConst(decl: VariableDeclaration): boolean {
  const list = decl.parent;
  return isVariableDeclarationList(list) && (list.flags & NodeFlags.Const) !== 0;
}
