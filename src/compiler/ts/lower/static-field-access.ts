import { SyntaxKind } from 'typescript/ast';
import type { Expression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import {
  isIdentifier,
  isParenthesizedExpression,
  isPrivateIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { irNameOf, type Binding, type LoweringScope } from '../context.js';
import { emittedMemberName, isPrivateName } from '../class-names/member-names.js';
import { nearestStaticOf } from '../class-names/nearest-static.js';
import { readsNamespaceMember } from '../class-names/static-chain.js';
import { isAccessorKind } from '../class-names/static-member.js';
import { isReadonlyMember } from '../class-names/member-modifiers.js';
import {
  staticFieldDeclaration,
  staticValueName,
  writtenOwner,
} from '../class-names/static-fields.js';
import { emittedMemberAt, emittedNamespaceValueAt } from '../file-function.js';

export const unparen = (e: Expression): Expression =>
  isParenthesizedExpression(e) ? unparen(e.expression) : e;

export const inStaticMember = (scope: LoweringScope): boolean =>
  scope.resolve('this') === undefined && scope.staticClass() !== undefined;

export function staticOwnerOf(obj: Expression, scope: LoweringScope): string | undefined {
  const e = unparen(obj);
  if (e.kind === SyntaxKind.ThisKeyword) {
    return scope.resolve('this') === undefined ? scope.staticClass() : undefined;
  }
  return isIdentifier(e) && scope.resolve(e.text) === undefined
    ? (scope.declaredName(e.text) ?? e.text)
    : undefined;
}

export function namespaceOwnerOf(
  node: PropertyAccessExpression,
  scope: LoweringScope,
): string | undefined {
  const emitted = emittedMemberAt(node);
  if (emitted === undefined || scope.resolveModuleValue(emitted) === undefined) return undefined;
  return emitted.slice(0, -(node.name.text.length + 1));
}

// Why: the IR holds a name once in a function, and the oracle, the code generator, the debugger
// and the inliner look a `param` and a `varref` up by name in one environment, so a module
// variable beside a parameter of its name would read the parameter. Source parameters are
// separated from module variables before lowering (#1009); this guard covers a synthesized one.
function hiddenByParameter(b: Binding, scope: LoweringScope): boolean {
  const holder = scope.resolveIr(irNameOf(b));
  if (holder === undefined || holder === b || holder.kind !== 'param') return false;
  return b.kind === 'modvar';
}

function readable(b: Binding | undefined, scope: LoweringScope): Binding | undefined {
  if (b === undefined || (b.kind !== 'module' && b.kind !== 'modvar')) return undefined;
  return hiddenByParameter(b, scope) ? undefined : b;
}

export function staticFieldBinding(
  owner: string,
  written: string,
  scope: LoweringScope,
  sourceFile: SourceFile,
): Binding | undefined {
  const member = emittedMemberName(written);
  const emitted = staticValueName(owner, member, sourceFile);
  if (emitted === undefined) return undefined;
  const name = staticFieldDeclaration(owner, member, sourceFile)?.name;
  const isPrivate = name !== undefined && isPrivateIdentifier(name);
  if (isPrivate !== isPrivateName(written)) return undefined;
  return readable(scope.resolveModuleValue(emitted), scope);
}

export function ownStaticBinding(
  owner: string,
  node: PropertyAccessExpression,
  scope: LoweringScope,
  sourceFile: SourceFile,
): Binding | undefined {
  const constant = emittedNamespaceValueAt(node);
  return constant === undefined
    ? staticFieldBinding(owner, node.name.text, scope, sourceFile)
    : readable(scope.resolveModuleValue(constant), scope);
}

export function staticFieldRead(
  owner: string,
  node: PropertyAccessExpression,
  scope: LoweringScope,
  sourceFile: SourceFile,
): { binding: Binding; declaredOn: string } | undefined {
  const written = node.name.text;
  const nearest =
    isPrivateName(written) || readsNamespaceMember(node)
      ? undefined
      : nearestStaticOf(owner, written, scope, sourceFile);
  if (isAccessorKind(nearest?.kind)) return undefined;
  const own = ownStaticBinding(owner, node, scope, sourceFile);
  if (own !== undefined) return { binding: own, declaredOn: owner };
  if (nearest === undefined) return undefined;
  const holder = scope.staticHolderOf(nearest.owner);
  const b = staticFieldBinding(holder, written, scope, sourceFile);
  return b === undefined ? undefined : { binding: b, declaredOn: holder };
}

export const replacesStaticField = (
  owner: string,
  written: string,
  scope: LoweringScope,
  sourceFile: SourceFile,
): boolean =>
  !isPrivateName(written) &&
  scope
    .ancestorsOf(owner)
    .some(
      (base) =>
        staticFieldBinding(scope.staticHolderOf(base), written, scope, sourceFile) !== undefined,
    );

export function inheritedStaticWrite(
  owner: string,
  node: PropertyAccessExpression,
  scope: LoweringScope,
  sourceFile: SourceFile,
): string | undefined {
  const written = node.name.text;
  const read = staticFieldRead(owner, node, scope, sourceFile);
  if (read === undefined || read.declaredOn === owner) return undefined;
  const shown = writtenOwner(owner, sourceFile);
  const declaredOn = writtenOwner(read.declaredOn, sourceFile);
  return (
    `"${shown}.${written}" is a static "${declaredOn}" declares, and assigning it through ` +
    `"${shown}" would give "${shown}" a copy of its own in TypeScript. Write ` +
    `"${declaredOn}.${written}".`
  );
}

export function constantWrite(
  node: PropertyAccessExpression,
  owner: string,
  sourceFile: SourceFile,
): string {
  const written = node.name.text;
  return emittedMemberAt(node) === undefined
    ? staticConstantWrite(owner, written, sourceFile)
    : `Cannot assign to "${node.getText(sourceFile)}": it is a constant of a namespace. Declare ` +
        `a variable at the top level of the file, "let ${written} = ...", and assign that.`;
}

function staticConstantWrite(owner: string, written: string, sourceFile: SourceFile): string {
  const decl = staticFieldDeclaration(owner, emittedMemberName(written), sourceFile);
  const readonly = decl !== undefined && isReadonlyMember(decl);
  const shown = `${writtenOwner(owner, sourceFile)}.${written}`;
  return readonly
    ? `Cannot assign to "${shown}" — it is static readonly.`
    : `"${shown}" is a module constant, since this file never assigns it, so it ` +
        `cannot change here. Assign it where it should change, "${shown} = ...", and ` +
        `it becomes a module variable.`;
}

export function inheritedPrivateStatic(owner: string, written: string, declaredIn: string): string {
  return (
    `"${owner}" has no "${written}": a private static is the class's own, and TypeScript throws ` +
    `where a body "${owner}" inherits reaches it through "this". Name the class that declares ` +
    `it, "${declaredIn}.${written}".`
  );
}

export function inheritedPrivateStaticField(
  owner: string,
  written: string,
  scope: LoweringScope,
  sourceFile: SourceFile,
): string | undefined {
  if (!isPrivateName(written)) return undefined;
  for (const base of scope.ancestorsOf(owner)) {
    if (staticFieldBinding(base, written, scope, sourceFile) !== undefined) {
      return inheritedPrivateStatic(
        writtenOwner(owner, sourceFile),
        written,
        writtenOwner(base, sourceFile),
      );
    }
  }
  return undefined;
}

export function readsStaticMember(callee: Expression, scope: LoweringScope): boolean {
  const e = unparen(callee);
  if (!isPropertyAccessExpression(e)) return false;
  if (e.expression.kind === SyntaxKind.SuperKeyword) return true;
  const owner = staticOwnerOf(e.expression, scope);
  return (
    owner !== undefined &&
    nearestStaticOf(owner, e.name.text, scope, e.getSourceFile()) !== undefined
  );
}
