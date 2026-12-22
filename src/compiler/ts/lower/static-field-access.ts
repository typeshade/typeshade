import ts from 'typescript';
import { irNameOf, type Binding, type LoweringScope } from '../context.js';
import {
  emittedMemberName,
  isPrivateName,
  writtenMemberName,
} from '../class-names/member-names.js';
import { isReadonlyMember, isStaticMember } from '../class-names/member-modifiers.js';
import {
  declaresStaticFunction,
  privateStaticFields,
  staticOwnerNameOf,
  staticValueOf,
} from '../class-names/static-fields.js';
import { emittedMemberAt, emittedNamespaceValueAt } from '../file-function.js';

export const unparen = (e: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(e) ? unparen(e.expression) : e;

export function staticOwnerOf(
  obj: ts.Expression,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
): string | undefined {
  const e = unparen(obj);
  if (e.kind === ts.SyntaxKind.ThisKeyword) {
    return scope.resolve('this') === undefined ? scope.staticClass() : undefined;
  }
  if (ts.isIdentifier(e) && scope.resolve(e.text) === undefined) {
    const declared = scope.declaredName(e.text) ?? e.text;
    const isNamespaceClass =
      scope.structByName(declared) !== undefined && !scope.isNamespace(declared);
    return isNamespaceClass ? staticOwnerNameOf(declared, sourceFile) : declared;
  }
  return undefined;
}

export function namespaceOwnerOf(
  node: ts.PropertyAccessExpression,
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
  sourceFile: ts.SourceFile,
): Binding | undefined {
  const member = emittedMemberName(written);
  const declared = staticValueOf(owner, member, sourceFile);
  if (declared === undefined) return undefined;
  const isPrivate = privateStaticFields(sourceFile).has(`${declared.holder}.${member}`);
  if (isPrivate !== isPrivateName(written)) return undefined;
  return readable(scope.resolveModuleValue(declared.emitted), scope);
}

export function ownStaticBinding(
  owner: string,
  node: ts.PropertyAccessExpression,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
): Binding | undefined {
  const constant = emittedNamespaceValueAt(node);
  return constant === undefined
    ? staticFieldBinding(owner, node.name.text, scope, sourceFile)
    : readable(scope.resolveModuleValue(constant), scope);
}

export function staticFieldRead(
  owner: string,
  node: ts.PropertyAccessExpression,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
): { binding: Binding; declaredOn: string } | undefined {
  const written = node.name.text;
  const own = ownStaticBinding(owner, node, scope, sourceFile);
  if (own !== undefined) return { binding: own, declaredOn: owner };
  if (isPrivateName(written) || declaresStaticFunction(owner, written, sourceFile)) {
    return undefined;
  }
  for (const base of scope.ancestorsOf(owner)) {
    const holder = scope.staticHolderOf(base);
    const b = staticFieldBinding(holder, written, scope, sourceFile);
    if (b !== undefined) return { binding: b, declaredOn: holder };
    if (declaresStaticFunction(holder, written, sourceFile)) return undefined;
  }
  return undefined;
}

export function inheritedStaticWrite(
  owner: string,
  node: ts.PropertyAccessExpression,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
): string | undefined {
  const written = node.name.text;
  const read = staticFieldRead(owner, node, scope, sourceFile);
  if (read === undefined || read.declaredOn === owner) return undefined;
  return (
    `"${owner}.${written}" is a static "${read.declaredOn}" declares, and assigning it through ` +
    `"${owner}" would give "${owner}" a copy of its own in TypeScript. Write ` +
    `"${read.declaredOn}.${written}".`
  );
}

export function constantWrite(
  node: ts.PropertyAccessExpression,
  owner: string,
  sourceFile: ts.SourceFile,
): string {
  const written = node.name.text;
  return emittedMemberAt(node) === undefined
    ? staticConstantWrite(owner, written, sourceFile)
    : `Cannot assign to "${node.getText(sourceFile)}": it is a constant of a namespace. Declare ` +
        `a variable at the top level of the file, "let ${written} = ...", and assign that.`;
}

function staticConstantWrite(owner: string, written: string, sourceFile: ts.SourceFile): string {
  let readonly = false;
  const walk = (n: ts.Node): void => {
    if (readonly) return;
    if (ts.isClassDeclaration(n) && n.name?.text === owner) {
      readonly = n.members.some(
        (m) =>
          ts.isPropertyDeclaration(m) &&
          isStaticMember(m) &&
          isReadonlyMember(m) &&
          writtenMemberName(m.name) === written,
      );
      return;
    }
    ts.forEachChild(n, walk);
  };
  walk(sourceFile);
  return readonly
    ? `Cannot assign to "${owner}.${written}" — it is static readonly.`
    : `"${owner}.${written}" is a module constant, since this file never assigns it, so it ` +
        `cannot change here. Assign it where it should change, "${owner}.${written} = ...", and ` +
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
  sourceFile: ts.SourceFile,
): string | undefined {
  if (!isPrivateName(written)) return undefined;
  for (const base of scope.ancestorsOf(owner)) {
    if (staticFieldBinding(base, written, scope, sourceFile) !== undefined) {
      return inheritedPrivateStatic(owner, written, base);
    }
  }
  return undefined;
}
