import type { ClassLikeDeclaration, Node, SourceFile } from 'typescript/ast';
import { findAncestor, isClassLikeDeclaration } from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { type LoweringScope } from '../../context.js';
import { TS_CODES, type TsCode } from '../../codes.js';
import { makeDiagnostic } from '../../diagnostic.js';
import { classExtends, keywordAccessVia, memberDeclarationInChain } from '../../class-names.js';
import { emittedMemberName, isPrivateName } from '../../class-names/member-names.js';
import { keywordAccessOf, type KeywordAccess } from '../../class-names/member-modifiers.js';
import { privateOwner } from '../../class-names/private-owner.js';
import { staticFieldDeclaration } from '../../class-names/static-fields.js';
import { classFunctionOf } from '../class-methods/model.js';
import { accessorFnName, methodFnName, sourceFileOf } from '../../joined-names.js';
import type { ClassFunction } from '../class-methods/model.js';
import { memberSiteOf } from '../../structs/field-function.js';
import { declaringClassOf } from '../class-methods/model.js';
import { emittedCallee } from '../../emitted-callee.js';

export function pushDiag(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode = TS_CODES.CLASS_MEMBER,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}

export const classLabel = (cls: ClassLikeDeclaration | undefined, fallback: string): string =>
  cls?.name?.text ?? fallback;

export function checkPrivateAccess(
  written: string,
  owner: ClassLikeDeclaration | undefined,
  ownerShown: string,
  at: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (!isPrivateName(written)) return true;
  const lexical = privateOwner(at, written);
  if (lexical !== undefined && (owner === undefined || lexical.cls === owner)) return true;
  pushDiag(
    diagnostics,
    sourceFile,
    at,
    `"${written}" is private to "${classLabel(owner, ownerShown)}", and this code is outside ` +
      `its class body. Reach it through a member "${classLabel(owner, ownerShown)}" declares ` +
      `without the "#".`,
  );
  return false;
}

export function checkKeywordAccess(
  found: KeywordAccess | undefined,
  foundOwner: ClassLikeDeclaration | undefined,
  member: string,
  receiver: string | undefined,
  at: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  isStatic = false,
): boolean {
  let access = found;
  let owner = foundOwner;
  if (access === undefined || owner === undefined) return true;
  const lexical = findAncestor(at, isClassLikeDeclaration);
  if (lexical !== undefined && lexical !== owner && classExtends(owner, lexical) === true) {
    const seen = memberDeclarationInChain(lexical, member, isStatic);
    if (seen !== undefined) {
      access = keywordAccessOf(seen);
      owner = findAncestor(seen, isClassLikeDeclaration);
      if (access === undefined || owner === undefined) return true;
    }
  }
  const ownerName = classLabel(owner, 'its class');
  const shown = `${ownerName}.${member}`;
  const via = keywordAccessVia(access, owner, at);
  if (via === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      at,
      access === 'private'
        ? `"${shown}" is private, so only the body of "${ownerName}" may name it. Reach it ` +
            `through a public member of "${ownerName}".`
        : `"${shown}" is protected, so only "${ownerName}" and the classes that extend it may ` +
            `name it. Reach it through a public member of "${ownerName}".`,
    );
    return false;
  }
  if (access !== 'protected' || via === 'granted' || via === owner || receiver === undefined) {
    return true;
  }
  const viaName = via.name?.text;
  if (
    viaName === undefined ||
    scope.structByName(viaName) === undefined ||
    receiver === viaName ||
    scope.extendsStruct(receiver, viaName)
  ) {
    return true;
  }
  pushDiag(
    diagnostics,
    sourceFile,
    at,
    `"${shown}" is protected, and "${viaName}" may name it only on a "${viaName}"; this object ` +
      `is a "${receiver}". Reach it through a public member of "${ownerName}".`,
  );
  return false;
}

export function checkFunctionAccess(
  cf: ClassFunction,
  receiver: string | undefined,
  at: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (cf.node === undefined || cf.member === undefined) return true;
  return checkKeywordAccess(
    keywordAccessOf(memberSiteOf(cf.node)),
    declaringClassOf(cf),
    cf.member,
    receiver,
    at,
    sourceFile,
    scope,
    diagnostics,
    cf.kind === 'static',
  );
}

export function checkFieldAccess(
  struct: string,
  written: string,
  at: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (isPrivateName(written)) return true;
  const r = scope.restrictedField(struct, emittedMemberName(written));
  if (r === undefined) return true;
  return checkKeywordAccess(r.access, r.owner, written, struct, at, sourceFile, scope, diagnostics);
}

export function checkStaticFieldAccess(
  declaredOn: string,
  written: string,
  at: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const decl = staticFieldDeclaration(declaredOn, emittedMemberName(written), sourceFile);
  if (decl === undefined) return true;
  return checkKeywordAccess(
    keywordAccessOf(decl),
    isClassLikeDeclaration(decl.parent) ? decl.parent : undefined,
    written,
    undefined,
    at,
    sourceFile,
    scope,
    diagnostics,
    true,
  );
}

export function memberFunctionOf(
  struct: string,
  written: string,
  role: 'method' | 'get' | 'set',
  scope: LoweringScope,
): { decl: FuncDecl; cf: ClassFunction } | undefined {
  const sourceFile = sourceFileOf(scope.calleeTable());
  if (sourceFile === undefined) return undefined;
  const fn =
    role === 'method'
      ? methodFnName(sourceFile, struct, emittedMemberName(written))
      : accessorFnName(sourceFile, struct, role, written);
  const decl = emittedCallee(scope, fn);
  const cf = decl === undefined ? undefined : classFunctionOf(decl);
  if (decl === undefined || cf === undefined) return undefined;
  if (cf.member !== written || (cf.accessor ?? 'method') !== role) return undefined;
  return { decl, cf };
}

export function privateFieldReadable(
  struct: string,
  written: string,
  at: Node,
  scope: LoweringScope,
): boolean {
  const field = scope.privateField(struct, emittedMemberName(written));
  if (field === undefined || field.written !== written) return false;
  return privateOwner(at, written)?.cls === field.owner;
}

export function visibleField(
  struct: string,
  written: string,
  at: Node,
  scope: LoweringScope,
): ShaderType | undefined {
  const emitted = emittedMemberName(written);
  const type = scope.fieldType(struct, emitted);
  if (type === undefined) return undefined;
  if (isPrivateName(written)) {
    return privateFieldReadable(struct, written, at, scope) ? type : undefined;
  }
  return scope.privateField(struct, emitted) === undefined ? type : undefined;
}
