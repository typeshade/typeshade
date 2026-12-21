import { ts } from '../api/index.js';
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

export function collectMember(build: ClassBuild, member: ts.ClassElement): void {
  const { sourceFile, diagnostics } = build.state;
  if (ts.isConstructorDeclaration(member)) return collectConstructor(build, member);
  if (ts.isMethodDeclaration(member)) return collectMethod(build, member);
  if (ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member))
    return collectAccessor(build, member);
  if (ts.isClassStaticBlockDeclaration(member)) {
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
  if (ts.isIndexSignatureDeclaration(member)) {
    diagnostics.push(
      classDiag(
        sourceFile,
        member,
        `An index signature has no layout; a struct is exactly the fields written here.`,
      ),
    );
    return;
  }
  if (!ts.isPropertyDeclaration(member)) return;
  const memberName = writtenMemberName(member.name);
  if (memberName === undefined) {
    diagnostics.push(memberNameDiag(sourceFile, member, build.structName));
    return;
  }
  if (holdsFunction(member)) return collectFunctionField(build, member, memberName);
  if (isStaticMember(member)) return collectStaticField(build, member, memberName);
  collectInstanceField(build, member, memberName);
}
