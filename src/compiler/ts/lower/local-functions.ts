import { hasNoWrittenResult } from '../abstract-const.js';
import ts from 'typescript';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { CollectedStruct } from '../struct-model.js';
import { TS_CODES } from '../codes.js';
import { spanOf } from '../span.js';
import { takesWidthCopies } from '../implicit-parameters.js';
import { isAsyncOrGenerator } from '../semantic.js';
import { recordLocalFunction, recordNamespaceFunction } from '../namespaces.js';
import { parseReturnType } from './function-signature.js';
import { parseParams } from './function-signature/parameters.js';
import { declarationOf, functionAround } from './closures.js';
import { functionParams } from './function-types.js';
import { isGenericLocal } from './local-functions/generic-copies.js';
import { markLocalDefaults, recordParamDefaults } from './param-defaults.js';
import {
  declaresFunction,
  localFunctionOf,
  push,
  type LocalFunctionDecl,
  type LocalFunction,
} from './local-functions/model.js';

export { aliasAt, bindLocal } from './local-functions/block-names.js';

export function namesLocalFunction(id: ts.Identifier): boolean {
  const declared = declarationOf(id);
  return (
    declared !== undefined && functionAround(declared) !== undefined && declaresFunction(declared)
  );
}

export const localFnName = (owner: string, local: string): string =>
  owner === '' ? local : `${owner}_${local}`;

export function declaredInFunction(decl: ts.Node): boolean {
  for (let at: ts.Node | undefined = decl.parent; at !== undefined; at = at.parent) {
    if (ts.isModuleDeclaration(at) || ts.isSourceFile(at)) return false;
    if (ts.isFunctionLike(at)) return true;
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
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[],
  names: LocalNames,
): LocalFunction[] {
  const out: LocalFunction[] = [];
  const taken = new Set<string>();
  for (const decl of decls) {
    const node = localFunctionOf(decl);
    if (!node) continue;
    if (decl.name === undefined || !ts.isIdentifier(decl.name)) continue;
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
    if (ts.isVariableDeclaration(decl) && isVar(decl)) {
      refuse();
      continue;
    }
    if (ts.isVariableDeclaration(decl) && !isConst(decl)) {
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
    if (ts.isVariableDeclaration(decl) && decl.type) {
      push(
        diagnostics,
        sourceFile,
        decl.type,
        `"${local}" is a function; its types are written on its own parameters and after ` +
          `them, not as a type on the const.`,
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
      { owner: shown },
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
      ...(fnAt.size > 0 || takesWidthCopies(node) || isGenericLocal(node)
        ? { takesFunctions: fnAt }
        : {}),
    });
  }
  return out;
}

function ownsItsBody(n: ts.Node): boolean {
  return (
    ts.isArrowFunction(n) ||
    ts.isFunctionExpression(n) ||
    ts.isFunctionDeclaration(n) ||
    ts.isMethodDeclaration(n) ||
    ts.isConstructorDeclaration(n) ||
    ts.isModuleDeclaration(n) ||
    ts.isClassDeclaration(n)
  );
}

export function declarationsIn(body: ts.Node): LocalFunctionDecl[] {
  const out: LocalFunctionDecl[] = [];
  const walk = (n: ts.Node): void => {
    if (ts.isFunctionDeclaration(n)) {
      out.push(n);
      return;
    }
    if (ownsItsBody(n)) return;
    if (ts.isVariableDeclaration(n)) out.push(n);
    ts.forEachChild(n, walk);
  };
  ts.forEachChild(body, walk);
  return out;
}

function unusedName(base: string, taken: Set<string>, isTaken: (name: string) => boolean): string {
  let name = base;
  for (let n = 1; taken.has(name) || isTaken(name); n++) name = `${base}_${String(n)}`;
  taken.add(name);
  return name;
}

function isVar(decl: ts.VariableDeclaration): boolean {
  const list = decl.parent;
  return (
    ts.isVariableDeclarationList(list) &&
    (list.flags & (ts.NodeFlags.Const | ts.NodeFlags.Let)) === 0
  );
}

function isConst(decl: ts.VariableDeclaration): boolean {
  const list = decl.parent;
  return ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.Const) !== 0;
}
