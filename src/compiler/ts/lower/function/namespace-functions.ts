import type { SourceFile } from 'typescript/ast';
import {
  isClassDeclaration,
  isFunctionDeclaration,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isVariableStatement,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { isMixinDeclaration } from '../../mixins.js';
import {
  eachNamespaceStatement,
  namespaceMemberName,
  refuseNamespaceStatement,
} from '../../namespaces.js';
import { isVarStatement } from '../../semantic.js';
import { stageCallOf } from '../../stage-call.js';
import { declaredFunctionName, type DeclaredFunction } from '../declared-function.js';
import { isNamespaceConst } from './namespace-names.js';
import { refuseSplitNamespaceNames } from '../../namespaces/split-names.js';

export interface NamespaceFunction {
  readonly node: DeclaredFunction;
  readonly name: string | undefined;
  readonly irName: string | undefined;
  readonly prefix: string;
}

export function namespaceFunctionsOf(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): NamespaceFunction[] {
  refuseSplitNamespaceNames(sourceFile, diagnostics);
  const decls: NamespaceFunction[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, diagnostics, (stmt, prefix) => {
    const node = stageCallOf(stmt)?.fn ?? (isFunctionDeclaration(stmt) ? stmt : undefined);
    if (node === undefined) {
      if (
        prefix !== '' &&
        !isNamespaceConst(stmt) &&
        !isClassDeclaration(stmt) &&
        !isInterfaceDeclaration(stmt) &&
        !(isTypeAliasDeclaration(stmt) && isTypeLiteralNode(stmt.type)) &&
        !(isVariableStatement(stmt) && isVarStatement(stmt))
      ) {
        refuseNamespaceStatement(stmt, prefix, sourceFile, diagnostics);
      }
      return;
    }
    if (isFunctionDeclaration(node) && isMixinDeclaration(node)) return;
    const name = declaredFunctionName(node)?.text;
    const irName = prefix === '' ? undefined : namespaceMemberName(prefix, name ?? '');
    decls.push({ node, name, irName, prefix });
  });
  return decls;
}
