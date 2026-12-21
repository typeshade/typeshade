import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  EnumDeclaration,
  Identifier,
  NewExpression,
  Node,
  SourceFile,
  TypeAliasDeclaration,
  VariableDeclaration,
} from 'typescript/ast';
import {
  findAncestor,
  isArrowFunction,
  isClassDeclaration,
  isClassExpression,
  isClassLikeDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isIdentifier,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isTypeAliasDeclaration,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { TS_CODES, type TsCode } from '../codes.js';
import {
  HANDLE_TYPE_NAMES,
  libraryNameSentence,
  lookupTypeName,
  mapTsTypeToShaderType,
} from '../type-map.js';
import {
  EXTRA_BUILTIN_FUNCTIONS,
  isCanonicalMathFn,
  resolveLangConst,
  resolveMathConst,
  resolveMathExpand,
  resolveMathFn,
} from '../math-alias.js';
import { removedCallSentence, removedConstantSentence } from '../removed-names.js';
import { isAtomicIntrinsic, isBarrierIntrinsic } from '../../../core/intrinsics.js';
import { isConsoleMethod } from '../../../core/console.js';
import { isMixinApplication } from '../mixins.js';
import { isCallerClassThis, staticThisClass } from '../class-names/static-this.js';
import { isStaticMember } from '../class-names/member-modifiers.js';
import { namespaceMember, qualifiedParts } from '../namespaces.js';
import { namesInScope, unknownNameSentence } from '../unknown-names.js';
import { arrayNewVerdict } from './array-constructor/form.js';
import {
  firstStatic,
  isStaticsOnly,
  namedStatics,
  namespaceStaticSentence,
} from './new-target/statics.js';
import { unparen, namePath, scopedDeclaration, typeNamed } from './new-target/scope.js';
import { staticNameOf } from './new-target/statics.js';

export type NewTarget =
  | {
      readonly kind: 'class';
      readonly flat: string;
      readonly dotted: string;
      readonly decl: ClassDeclaration;
    }
  /** A value that holds a class, `const A = B` or `const Q = class {…}`: a class is no value
   *  here, which its declaration is refused for, and the `new` adds nothing (Rule 12.4). */
  | { readonly kind: 'held' }
  /** Anything else, with the sentence that says what it is and the code the sentence takes. */
  | { readonly kind: 'refused'; readonly message: string; readonly code: TsCode };

const BUILTIN_CALLEES: ReadonlySet<string> = new Set([
  'select',
  'random',
  'fill',
  'sum',
  'any',
  'all',
  'none',
  'zip',
  'workgroupUniformLoad',
]);

const NO_CONSTRUCTOR_NAMES: ReadonlySet<string> = new Set([
  'atomic',
  'ptr',
  'uniform',
  'storage',
  'workgroup',
  'override',
]);

const hasNoConstructor = (name: string): boolean =>
  HANDLE_TYPE_NAMES.has(name) || NO_CONSTRUCTOR_NAMES.has(name);

const refused = (message: string, code: TsCode = TS_CODES.CLASS_MEMBER): NewTarget => ({
  kind: 'refused',
  message,
  code,
});

function asCall(node: NewExpression, shown: string, sourceFile: SourceFile): string {
  const types = node.typeArguments?.map((t) => t.getText(sourceFile)).join(', ');
  const args = (node.arguments ?? []).map((a) => a.getText(sourceFile)).join(', ');
  return `${shown}${types === undefined ? '' : `<${types}>`}(${args})`;
}

const isAbstract = (decl: ClassDeclaration): boolean =>
  decl.modifiers?.some((m) => m.kind === SyntaxKind.AbstractKeyword) ?? false;

const abstractNewMessage = (shown: string): string =>
  `"${shown}" is abstract, so there is no instance of it to build. Construct a class that ` +
  `extends it.`;

const typeTarget = (shown: string): NewTarget =>
  refused(
    `"${shown}" is a type, not a value: an interface and a type alias declare a shape and ` +
      `carry no constructor. Write the object literal, { field: value }, or declare ` +
      `"${shown}" as a class to give it one.`,
  );

function aliasTarget(
  decl: TypeAliasDeclaration,
  shown: string,
  node: NewExpression,
  sourceFile: SourceFile,
): NewTarget {
  const kind = mapTsTypeToShaderType(decl.type, sourceFile, undefined)?.kind;
  if (kind !== 'scalar' && kind !== 'vec' && kind !== 'mat' && kind !== 'array') {
    return typeTarget(shown);
  }
  const target = decl.type.getText(decl.getSourceFile());
  const args = (node.arguments ?? []).map((a) => a.getText(sourceFile)).join(', ');
  return refused(
    `"${shown}" is a type alias of ${target}, which is built without "new": ${target}(${args}).`,
  );
}

const unknownTarget = (id: Identifier): NewTarget =>
  refused(
    unknownNameSentence(`Unknown identifier "${id.text}".`, id.text, namesInScope(id, 'class')),
    TS_CODES.UNKNOWN_NAME,
  );

function holdsClass(decl: VariableDeclaration): boolean {
  const init = decl.initializer === undefined ? undefined : unparen(decl.initializer);
  if (init === undefined) return false;
  if (isClassExpression(init)) return true;
  return isIdentifier(init) && isClassDeclaration(scopedDeclaration(init) ?? init);
}

const functionTarget = (shown: string, node: NewExpression, sourceFile: SourceFile) =>
  refused(
    `"${shown}" is a function, which is called without "new": ${asCall(node, shown, sourceFile)}.`,
  );

const valueTarget = (shown: string): NewTarget => refused(`"${shown}" is a value, not a class.`);

const noMember = (reached: string, member: string, kind = 'member'): NewTarget =>
  refused(`"${reached}" has no ${kind} "${member}".`, TS_CODES.UNKNOWN_NAME);

function enumSentence(decl: EnumDeclaration, shown: string, sourceFile: SourceFile): string {
  const first = decl.members.find((m) => isIdentifier(m.name))?.name.getText(sourceFile);
  return first === undefined
    ? `"${shown}" is an enum, whose values are its members.`
    : `"${shown}" is an enum, whose values are its members: ${shown}.${first}.`;
}

export function notAValueSentence(
  id: Identifier,
  sourceFile: SourceFile,
): string | null | undefined {
  let decl = scopedDeclaration(id);
  let name = id.text;
  let at: Node = id;
  for (; decl !== undefined && isModuleDeclaration(decl); at = at.parent) {
    const access = at.parent;
    if (!isPropertyAccessExpression(access) || access.expression !== at) break;
    const member = namespaceMember(decl, access.name.text);
    if (member === undefined) break;
    decl = member;
    name = `${name}.${access.name.text}`;
  }
  if (decl === undefined) {
    const type = typeNamed(id, name);
    if (type === 'type parameter') return `"${name}" is a type parameter, not a value.`;
    return type === undefined ? undefined : `"${name}" is a type, not a value.`;
  }
  const inNamespace = isModuleBlock(decl.parent);
  if (isEnumDeclaration(decl) && inNamespace) return null;
  if (isClassDeclaration(decl) && inNamespace && decl.name !== undefined) {
    const read = at.parent;
    const memberRead = isPropertyAccessExpression(read) && read.expression === at;
    const member = memberRead
      ? read.name.text
      : isStaticsOnly(decl)
        ? staticNameOf(firstStatic(decl), sourceFile)
        : undefined;
    if (member !== undefined) {
      const declared = namedStatics(decl).some((m) => staticNameOf(m, sourceFile) === member);
      return declared || !memberRead || decl.heritageClauses !== undefined
        ? namespaceStaticSentence(name, decl.name.text, member)
        : `"${name}" has no static member "${member}".`;
    }
  }
  if (isEnumDeclaration(decl)) return enumSentence(decl, name, sourceFile);
  if (isInterfaceDeclaration(decl) || isTypeAliasDeclaration(decl)) {
    return `"${name}" is a type, not a value.`;
  }
  if (isModuleDeclaration(decl)) {
    const body = decl.body;
    const constant =
      body !== undefined && isModuleBlock(body)
        ? body.statements
            .filter(isVariableStatement)
            .find((st) => st.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword))
            ?.declarationList.declarations.find((d) => isIdentifier(d.name))
        : undefined;
    return constant === undefined
      ? `"${name}" is a namespace, not a value.`
      : `"${name}" is a namespace, not a value: its values are its members, ` +
          `${name}.${constant.name.getText(sourceFile)}.`;
  }
  if (!isClassDeclaration(decl)) return undefined;
  if (isAbstract(decl)) {
    return `"${name}" is an abstract class, not a value. Build a class that extends it.`;
  }
  const first = isStaticsOnly(decl) ? firstStatic(decl) : undefined;
  if (first !== undefined) {
    const member = `${name}.${staticNameOf(first, sourceFile)!}`;
    return (
      `"${name}" is a class of static members, not a value: its values are its members, ` +
      `${isPropertyDeclaration(first) ? member : `${member}(...)`}.`
    );
  }
  return findAncestor(id, isFunctionLike) === undefined
    ? `"${name}" is a class, not a value.`
    : `"${name}" is a class, not a value. Build one with "new ${name}(...)".`;
}

function classify(
  decl: Node,
  shown: string,
  node: NewExpression,
  sourceFile: SourceFile,
): NewTarget {
  if (isClassDeclaration(decl)) {
    if (isAbstract(decl)) return refused(abstractNewMessage(shown));
    const parts = qualifiedParts(decl);
    return { kind: 'class', flat: parts.join('_'), dotted: parts.join('.'), decl };
  }
  const holdsFunction =
    isVariableDeclaration(decl) &&
    decl.initializer !== undefined &&
    (isArrowFunction(decl.initializer) || isFunctionExpression(decl.initializer));
  if (isFunctionDeclaration(decl) || holdsFunction) {
    return functionTarget(shown, node, sourceFile);
  }
  if (isEnumDeclaration(decl)) return refused(enumSentence(decl, shown, sourceFile));
  if (isModuleDeclaration(decl)) return refused(`"${shown}" is a namespace, not a class.`);
  if (isTypeAliasDeclaration(decl)) return aliasTarget(decl, shown, node, sourceFile);
  if (isInterfaceDeclaration(decl)) return typeTarget(shown);
  if (isVariableDeclaration(decl) && isMixinApplication(decl, sourceFile)) {
    return refused(
      `"${shown}" is a mixin applied to a class, and is built through a class that extends ` +
        `it: class C extends ${shown} {}, then new C().`,
    );
  }
  if (isVariableDeclaration(decl) && holdsClass(decl)) return { kind: 'held' };
  return valueTarget(shown);
}

function memberOf(
  decl: EnumDeclaration | ClassDeclaration,
  reached: string,
  member: string,
  shown: string,
  node: NewExpression,
  sourceFile: SourceFile,
): NewTarget {
  if (isEnumDeclaration(decl)) {
    return decl.members.some((m) => m.name.getText(sourceFile) === member)
      ? valueTarget(shown)
      : noMember(reached, member);
  }
  const found = decl.members.find(
    (m) => isStaticMember(m) && staticNameOf(m, sourceFile) === member,
  );
  if (found === undefined) return noMember(reached, member, 'static member');
  return isMethodDeclaration(found) ? functionTarget(shown, node, sourceFile) : valueTarget(shown);
}

function hostMember(
  root: 'Math' | 'console',
  rest: readonly Identifier[],
  shown: string,
  node: NewExpression,
  sourceFile: SourceFile,
): NewTarget {
  const member = rest[0]!.text;
  const isFunction =
    root === 'Math'
      ? resolveMathFn(member) !== undefined || resolveMathExpand(member) !== undefined
      : isConsoleMethod(member);
  const isValue = root === 'Math' && resolveMathConst(member) !== undefined;
  if (!isFunction && !isValue) return noMember(root, member);
  if (rest.length > 1) return noMember(`${root}.${member}`, rest[1]!.text);
  return isFunction ? functionTarget(shown, node, sourceFile) : valueTarget(shown);
}

function undeclared(id: Identifier, node: NewExpression, sourceFile: SourceFile): NewTarget {
  const name = id.text;
  const type = typeNamed(node, name);
  if (type === 'type parameter') return refused(`"${name}" is a type parameter, not a class.`);
  if (type !== undefined && isTypeAliasDeclaration(type)) {
    return aliasTarget(type, name, node, sourceFile);
  }
  if (type !== undefined) return typeTarget(name);
  if (lookupTypeName(name) !== undefined || name === 'array') {
    return refused(
      `"${name}" is a WGSL constructor, which is called without "new": ` +
        `${asCall(node, name, sourceFile)}.`,
    );
  }
  if (hasNoConstructor(name)) {
    return refused(`"${name}" is a type, not a value, and WGSL gives it no constructor.`);
  }
  const library = libraryNameSentence(name, 'class');
  if (library !== undefined) return refused(library);
  const removed = removedCallSentence(name) ?? removedConstantSentence(name);
  if (removed !== undefined) return refused(removed, TS_CODES.UNKNOWN_NAME);
  if (
    isCanonicalMathFn(name) ||
    EXTRA_BUILTIN_FUNCTIONS.has(name) ||
    resolveMathExpand(name) ||
    isAtomicIntrinsic(name) ||
    isBarrierIntrinsic(name) ||
    BUILTIN_CALLEES.has(name)
  ) {
    return functionTarget(name, node, sourceFile);
  }
  if (resolveLangConst(name) !== undefined) return valueTarget(name);
  return unknownTarget(id);
}

export function newTargetOf(node: NewExpression, sourceFile: SourceFile): NewTarget {
  const target = unparen(node.expression);
  const shown = target.getText(sourceFile);
  const path = namePath(target);
  if (path === undefined) {
    return refused(
      `A class this file declares is built with "new", and "${shown}" is not one of them.`,
    );
  }
  const [root, ...rest] = path as [Identifier, ...Identifier[]];
  let decl = scopedDeclaration(root);
  if (decl === undefined) {
    if (rest.length === 0) return undeclared(root, node, sourceFile);
    if (root.text === 'Math' || root.text === 'console') {
      return hostMember(root.text, rest, shown, node, sourceFile);
    }
    return unknownTarget(root);
  }
  let reached = root.text;
  for (const [i, part] of rest.entries()) {
    if (isEnumDeclaration(decl) || isClassDeclaration(decl)) {
      const upTo = [reached, ...rest.slice(0, i + 1).map((p) => p.text)].join('.');
      return memberOf(decl, reached, part.text, upTo, node, sourceFile);
    }
    if (!isModuleDeclaration(decl)) return valueTarget(shown);
    const member: Node | undefined = namespaceMember(decl, part.text);
    if (member === undefined) return noMember(reached, part.text);
    decl = member;
    reached = `${reached}.${part.text}`;
  }
  return classify(decl, shown, node, sourceFile);
}

function enclosingClassName(node: Node): string | undefined {
  for (let at: Node | undefined = node.parent; at !== undefined; at = at.parent) {
    if (isClassLikeDeclaration(at)) return at.name?.text;
  }
  return undefined;
}

export const thisObjectNewMessage = (node: NewExpression): string =>
  `"this" here is an object, not a class, so "new" cannot build one from it. Name the class, ` +
  `"new ${enclosingClassName(node) ?? 'C'}(...)"; "new this()" builds the class in a static ` +
  `member.`;

export function newRefusal(
  node: NewExpression,
  sourceFile: SourceFile,
): { readonly message: string; readonly code: TsCode } | undefined {
  const array = arrayNewVerdict(node);
  if (array !== undefined) return array === 'built-here' ? undefined : array;
  const target = unparen(node.expression);
  if (target.kind === SyntaxKind.ThisKeyword) {
    const cls = staticThisClass(target);
    if (cls === undefined) {
      return { message: thisObjectNewMessage(node), code: TS_CODES.CLASS_MEMBER };
    }
    return isAbstract(cls) && !isCallerClassThis(target)
      ? { message: abstractNewMessage(cls.name?.text ?? ''), code: TS_CODES.CLASS_MEMBER }
      : undefined;
  }
  const t = newTargetOf(node, sourceFile);
  return t.kind === 'refused' ? t : undefined;
}
