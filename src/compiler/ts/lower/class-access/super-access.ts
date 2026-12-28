import { readConstant } from '../module-read.js';
import type { Node, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { irNameOf, type LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { MISSING_HALF, NO_SUPER, classFunctionOf, superFieldKey } from '../class-methods/model.js';
import { replacedStaticText } from '../class-methods/static-messages.js';
import { superFunctionValue } from '../class-methods/static-super-call.js';
import { inStaticMember, staticFieldBinding } from '../static-field-access.js';
import { checkFunctionAccess, checkStaticFieldAccess, pushDiag, visibleField } from './checks.js';
import { callOf } from './accessor-call.js';
import type { AccessorTarget } from './accessor-target.js';
import { emittedCallee } from '../../emitted-callee.js';

function superReceiver(
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const self = scope.resolve('this');
  if (self === undefined || self.type.kind !== 'struct') {
    pushDiag(diagnostics, sourceFile, node, NO_SUPER);
    return undefined;
  }
  return self.kind === 'param'
    ? { op: 'param', type: self.type, name: irNameOf(self) }
    : { op: 'varref', type: self.type, name: irNameOf(self) };
}

const superField = (written: string, scope: LoweringScope): string | undefined =>
  inStaticMember(scope) ? scope.superMethods()?.get(superFieldKey(written)) : undefined;

function superHalf(
  written: string,
  half: 'get' | 'set',
  scope: LoweringScope,
): FuncDecl | undefined {
  const fn = scope.superMethods()?.get(`${half} ${written}`);
  return fn === undefined || fn === MISSING_HALF ? undefined : emittedCallee(scope, fn);
}

function superMiss(
  node: PropertyAccessExpression,
  half: 'get' | 'set',
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const written = node.name.text;
  const shown = `super.${written}`;
  const self = scope.resolve('this');
  const struct = self?.type.kind === 'struct' ? self.type.name : undefined;
  const replaced = replacedStaticText(written, scope);
  if (replaced !== undefined) {
    pushDiag(diagnostics, sourceFile, node, replaced);
    return;
  }
  const other = scope.superMethods()?.get(`${half} ${written}`) === MISSING_HALF;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    other
      ? half === 'get'
        ? `"${shown}" has a setter and no getter above this class, so there is nothing to read.`
        : `"${shown}" has a getter and no setter above this class, so it cannot be assigned.`
      : struct !== undefined && visibleField(struct, written, node.name, scope) !== undefined
        ? `"${shown}" names a field, and a field is the object's own, which "super" does not ` +
          `reach. Write "this.${written}".`
        : scope.moduleScopeKind() !== undefined
          ? `"${shown}" in the initializer of a static field is not supported yet.`
          : inStaticMember(scope)
            ? `Nothing above this class declares a static accessor or field "${written}", so ` +
              `"${shown}" names nothing.`
            : `Nothing above this class declares an accessor "${written}", so "${shown}" names ` +
              `nothing.`,
  );
}

export function lowerSuperAccessorRead(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const written = node.name.text;
  const fieldOwner = superField(written, scope);
  if (fieldOwner !== undefined) {
    const b = staticFieldBinding(scope.staticHolderOf(fieldOwner), written, scope, sourceFile);
    if (b === undefined) {
      const held = superFunctionValue(node, sourceFile, scope, diagnostics);
      if (held !== undefined) return held.value;
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"super.${written}" names the static "${written}" of "${fieldOwner}", which this ` +
          `module emits no value for.`,
        TS_CODES.UNKNOWN_NAME,
      );
      return undefined;
    }
    if (!checkStaticFieldAccess(fieldOwner, written, node.name, sourceFile, scope, diagnostics)) {
      return undefined;
    }
    return b.kind === 'modvar'
      ? { op: 'varref', type: b.type, name: irNameOf(b) }
      : readConstant(b, node);
  }
  const statik = inStaticMember(scope);
  const recv = statik ? undefined : superReceiver(node, sourceFile, scope, diagnostics);
  if (!statik && recv === undefined) return undefined;
  const getter = superHalf(written, 'get', scope);
  if (getter === undefined) {
    const held = statik ? superFunctionValue(node, sourceFile, scope, diagnostics) : undefined;
    if (held !== undefined) return held.value;
    superMiss(node, 'get', sourceFile, scope, diagnostics);
    return undefined;
  }
  const cf = classFunctionOf(getter);
  const self = recv?.type.kind === 'struct' ? recv.type.name : undefined;
  if (
    cf !== undefined &&
    !checkFunctionAccess(cf, self, node.name, sourceFile, scope, diagnostics)
  ) {
    return undefined;
  }
  if (!scope.calleeReady(getter, node, sourceFile, diagnostics)) return undefined;
  return callOf(getter, recv === undefined ? [] : [recv], sourceFile, node);
}

export function superAccessorTarget(
  node: PropertyAccessExpression,
  reads: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): AccessorTarget | undefined {
  const written = node.name.text;
  const fieldOwner = superField(written, scope);
  if (fieldOwner !== undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Assigning "super.${written}" writes the static "${written}" of "this" in TypeScript, not ` +
        `the one "${fieldOwner}" declares. Write "this.${written}" or "${fieldOwner}.${written}".`,
    );
    return undefined;
  }
  const statik = inStaticMember(scope);
  const recv = statik ? undefined : superReceiver(node, sourceFile, scope, diagnostics);
  if (!statik && recv === undefined) return undefined;
  const setter = superHalf(written, 'set', scope);
  if (setter === undefined) {
    superMiss(node, 'set', sourceFile, scope, diagnostics);
    return undefined;
  }
  const getter = reads ? superHalf(node.name.text, 'get', scope) : undefined;
  if (reads && getter === undefined) {
    superMiss(node, 'get', sourceFile, scope, diagnostics);
    return undefined;
  }
  const self = recv?.type.kind === 'struct' ? recv.type.name : undefined;
  const on = recv === undefined ? [] : [recv];
  if (getter !== undefined && !scope.calleeReady(getter, node, sourceFile, diagnostics)) {
    return undefined;
  }
  if (!scope.calleeReady(setter, node, sourceFile, diagnostics)) return undefined;
  for (const half of [setter, getter]) {
    const cf = half === undefined ? undefined : classFunctionOf(half);
    if (
      cf !== undefined &&
      !checkFunctionAccess(cf, self, node.name, sourceFile, scope, diagnostics)
    ) {
      return undefined;
    }
  }
  return {
    type: setter.params[setter.params.length - 1]!.type,
    read: getter === undefined ? undefined : callOf(getter, on, sourceFile, node),
    write: (v: Expr): Stmt => ({
      s: 'call',
      expr: callOf(setter, [...on, v], sourceFile, node),
    }),
  };
}
