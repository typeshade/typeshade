import type { Node, SourceFile } from 'typescript/ast';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { isPrivateName } from '../../class-names/member-names.js';
import { privateOwner } from '../../class-names/private-owner.js';
import { emittedClassName, writtenOwner } from '../../class-names/static-fields.js';
import { inheritedPrivateStatic } from '../static-field-access.js';
import type { ClassFunction } from '../class-methods/model.js';
import { pushDiag } from './checks.js';
import { declaringClassOf } from '../class-methods/model.js';

export function checkPrivateStatic(
  owner: string,
  written: string,
  at: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  scope?: LoweringScope,
): boolean {
  if (!isPrivateName(written)) return true;
  const lexical = privateOwner(at, written);
  const declaredIn = lexical === undefined ? undefined : emittedClassName(lexical.cls);
  if (declaredIn === owner) return true;
  const shown = writtenOwner(owner, sourceFile);
  pushDiag(
    diagnostics,
    sourceFile,
    at,
    declaredIn !== undefined && scope?.extendsStruct(owner, declaredIn) === true
      ? inheritedPrivateStatic(shown, written, writtenOwner(declaredIn, sourceFile))
      : `"${written}" is private to "${shown}", and this code is outside its class body. Reach ` +
          `it through a member "${shown}" declares without the "#".`,
  );
  return false;
}

export function checkInheritedPrivateStatic(
  cf: ClassFunction,
  owner: string,
  at: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (cf.kind !== 'static' || cf.member === undefined || !isPrivateName(cf.member)) return true;
  const cls = declaringClassOf(cf);
  const declaredIn = cls === undefined ? undefined : emittedClassName(cls);
  if (declaredIn === undefined || declaredIn === owner) return true;
  pushDiag(
    diagnostics,
    sourceFile,
    at,
    inheritedPrivateStatic(
      writtenOwner(owner, sourceFile),
      cf.member,
      writtenOwner(declaredIn, sourceFile),
    ),
  );
  return false;
}
