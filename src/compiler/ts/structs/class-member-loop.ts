import type { ClassElement } from 'typescript/ast';
import {
  isClassStaticBlockDeclaration,
  isConstructorDeclaration,
  isGetAccessorDeclaration,
  isIndexSignatureDeclaration,
  isMethodDeclaration,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import { projectedAnnotationStarts } from '../abstract-const/projected.js';
import { holdsFunction } from '../class-names/method-shape.js';
import { isStaticMember } from '../class-names/member-modifiers.js';
import { writtenMemberName } from '../class-names/member-names.js';
import type { ClassBuild } from './class-build.js';
import { classDiag } from './diagnostics.js';
import { collectConstructor } from './constructor-member.js';
import { collectAccessor, collectMethod } from './function-member.js';
import { memberNameDiag } from './member-name-diag.js';
import {
  collectFunctionField,
  collectInstanceField,
  collectStaticField,
} from './property-member.js';

export function collectMember(build: ClassBuild, member: ClassElement): void {
  const { sourceFile, diagnostics } = build.state;
  if (isConstructorDeclaration(member)) return collectConstructor(build, member);
  if (isMethodDeclaration(member)) return collectMethod(build, member);
  if (isGetAccessorDeclaration(member) || isSetAccessorDeclaration(member))
    return collectAccessor(build, member);
  if (isClassStaticBlockDeclaration(member)) {
    diagnostics.push(
      classDiag(
        sourceFile,
        member,
        `A static block runs when the class is defined, and a shader has no such moment. ` +
          `Give each static field its value where it is declared.`,
      ),
    );
    return;
  }
  if (isIndexSignatureDeclaration(member)) {
    if (projectedAnnotationStarts(sourceFile)?.has(member.pos - 1) === true) return;
    diagnostics.push(
      classDiag(
        sourceFile,
        member,
        `An index signature has no layout; a struct is exactly the fields written here.`,
      ),
    );
    return;
  }
  if (!isPropertyDeclaration(member)) return;
  const memberName = writtenMemberName(member.name);
  if (memberName === undefined) {
    diagnostics.push(memberNameDiag(sourceFile, member, build.structName));
    return;
  }
  if (holdsFunction(member)) return collectFunctionField(build, member, memberName);
  if (isStaticMember(member)) return collectStaticField(build, member, memberName);
  collectInstanceField(build, member, memberName);
}
