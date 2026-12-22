import type { PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { checkFunctionAccess, checkPrivateAccess } from '../class-access/checks.js';
import { checkInheritedPrivateStatic } from '../class-access/private-static.js';
import { declaringClassOf, type ClassFunction } from './model.js';

export function reachesStaticMember(
  cf: ClassFunction,
  owner: string,
  callee: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const member = callee.name.text;
  return (
    checkPrivateAccess(member, declaringClassOf(cf), owner, callee.name, sourceFile, diagnostics) &&
    checkInheritedPrivateStatic(cf, owner, callee, sourceFile, diagnostics) &&
    checkFunctionAccess(cf, undefined, callee.name, sourceFile, scope, diagnostics)
  );
}

export function reachesInstanceMember(
  cf: ClassFunction,
  name: string,
  callee: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const member = callee.name.text;
  return (
    checkPrivateAccess(member, declaringClassOf(cf), name, callee.name, sourceFile, diagnostics) &&
    checkFunctionAccess(cf, name, callee.name, sourceFile, scope, diagnostics)
  );
}
