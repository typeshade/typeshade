import type { AccessorDeclaration, MethodDeclaration } from 'typescript/ast';
import { isGetAccessorDeclaration } from 'typescript/ast/is';
import { emittedMemberName, writtenMemberName } from '../class-names/member-names.js';
import { isStaticMember } from '../class-names/member-modifiers.js';
import type { ClassBuild } from './class-build.js';
import { twoBodies, twoHalves } from './class-wording.js';
import { memberNameDiag } from './member-name-diag.js';

export function collectMethod(build: ClassBuild, member: MethodDeclaration): void {
  const { sourceFile, diagnostics } = build.state;
  const memberName = writtenMemberName(member.name);
  if (!member.body) {
    if (memberName !== undefined) build.withholdAbstract(member, memberName);
    return;
  }
  const isStatic = isStaticMember(member);
  if (isStatic) build.staticFunctions++;
  if (memberName === undefined) {
    diagnostics.push(memberNameDiag(sourceFile, member, build.structName));
    return;
  }
  const shownAs = build.shownMember(member, memberName);
  const twice = twoBodies(build.ownerOf(member), memberName);
  if (!build.claimFunction(emittedMemberName(memberName), shownAs, member.name, twice)) return;
  if (
    !build.claimKind(`${isStatic ? 'static ' : ''}${memberName}`, 'method', member.name, memberName)
  )
    return;
  build.methods.push(member);
}

export function collectAccessor(build: ClassBuild, member: AccessorDeclaration): void {
  const { sourceFile, diagnostics } = build.state;
  const memberName = writtenMemberName(member.name);
  if (!member.body) {
    if (memberName !== undefined) build.withholdAbstract(member, memberName);
    return;
  }
  const isStatic = isStaticMember(member);
  if (isStatic) build.staticFunctions++;
  if (memberName === undefined) {
    diagnostics.push(memberNameDiag(sourceFile, member, build.structName));
    return;
  }
  const half = isGetAccessorDeclaration(member) ? 'get' : 'set';
  const shownAs = build.shownMember(member, memberName, half);
  const twice = twoHalves(build.ownerOf(member), memberName, half);
  if (!build.claimFunction(`${half}_${emittedMemberName(memberName)}`, shownAs, member.name, twice))
    return;
  if (
    !build.claimKind(
      `${isStatic ? 'static ' : ''}${memberName}`,
      'accessor',
      member.name,
      memberName,
    )
  )
    return;
  build.accessors.push(member);
}
