import type { ts } from '../../api/index.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { isPrivateName } from '../../class-names/member-names.js';
import { privateOwner } from '../../class-names/private-owner.js';
import { inheritedPrivateStatic } from '../static-field-access.js';
import type { ClassFunction } from '../class-methods/model.js';
import { declaringClass, pushDiag } from './checks.js';

export function checkPrivateStatic(
  owner: string,
  written: string,
  at: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  scope?: LoweringScope,
): boolean {
  if (!isPrivateName(written)) return true;
  const lexical = privateOwner(at, written);
  const declaredIn = lexical?.cls.name?.text;
  if (declaredIn === owner) return true;
  pushDiag(
    diagnostics,
    sourceFile,
    at,
    declaredIn !== undefined && scope?.extendsStruct(owner, declaredIn) === true
      ? inheritedPrivateStatic(owner, written, declaredIn)
      : `"${written}" is private to "${owner}", and this code is outside its class body. Reach ` +
          `it through a member "${owner}" declares without the "#".`,
  );
  return false;
}

export function checkInheritedPrivateStatic(
  cf: ClassFunction,
  owner: string,
  at: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (cf.kind !== 'static' || cf.member === undefined || !isPrivateName(cf.member)) return true;
  const declaredIn = declaringClass(cf)?.name?.text;
  if (declaredIn === undefined || declaredIn === owner) return true;
  pushDiag(diagnostics, sourceFile, at, inheritedPrivateStatic(owner, cf.member, declaredIn));
  return false;
}
