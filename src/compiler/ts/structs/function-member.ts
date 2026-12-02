import ts from 'typescript';
import { emittedMemberName, isStaticMember, writtenMemberName } from '../class-names.js';
import type { ClassBuild } from './class-build.js';
import { twoBodies, twoHalves } from './class-wording.js';
import { classDiag } from './diagnostics.js';
import { methodOfField } from './field-shapes.js';
import { memberNameDiag } from './member-name-diag.js';

export function functionFieldRefusal(
  member: ts.PropertyDeclaration,
  fn: ts.ArrowFunction | ts.FunctionExpression,
  structName: string,
  memberName: string,
): { at: ts.Node; message: string } | undefined {
  const shown = `${structName}.${memberName}`;
  if (isStaticMember(member)) {
    return {
      at: member,
      message:
        `A static field holding a function is a static method: write ` +
        `"static ${memberName}(...) { ... }".`,
    };
  }
  if ((fn.typeParameters?.length ?? 0) > 0) {
    return {
      at: fn,
      message:
        `"${shown}" takes type parameters, and a method does not; write it as a generic ` +
        `function of the module.`,
    };
  }
  return undefined;
}

export function collectMethod(build: ClassBuild, member: ts.MethodDeclaration): void {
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

export function collectAccessor(build: ClassBuild, member: ts.AccessorDeclaration): void {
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
  const half = ts.isGetAccessorDeclaration(member) ? 'get' : 'set';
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

export function collectFunctionField(
  build: ClassBuild,
  member: ts.PropertyDeclaration,
  memberName: string,
): void {
  const fn = member.initializer as ts.ArrowFunction | ts.FunctionExpression;
  const why = functionFieldRefusal(member, fn, build.structName, memberName);
  if (why !== undefined) {
    build.state.diagnostics.push(classDiag(build.state.sourceFile, why.at, why.message));
    build.withheldFunctions.add(emittedMemberName(memberName));
    return;
  }
  const twice = twoBodies(build.ownerOf(member), memberName);
  const shownAs = build.shownMember(member, memberName);
  if (!build.claimFunction(emittedMemberName(memberName), shownAs, member.name, twice)) return;
  if (!build.claimKind(memberName, 'method', member.name, memberName)) return;
  build.methods.push(methodOfField(member, fn));
}
