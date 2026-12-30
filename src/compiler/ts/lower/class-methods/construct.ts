import { isIdentifier } from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { SyntaxKind } from 'typescript/ast';
import type { NewExpression, Node, SourceFile } from 'typescript/ast';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { writtenOwner } from '../../class-names/static-fields.js';
import { boolT, f32T, i32T, u32T } from '../../../../core/ir/types.js';
import { isUnion, startTagOf } from '../../union/registry.js';
import { zeroOfInner } from '../../optional/values.js';
import { zeroArrayOf } from '../../large-zero/marker.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { FieldInit } from '../../struct-model.js';
import { authorTypeText, irNameOf, type LoweringScope } from '../../context.js';
import { currentTypeArguments, withTypeArguments } from '../../generics.js';
import { ambiguousNew, newInstanceName } from '../../generic-structs.js';
import { newRefusal, newTargetOf, thisObjectNewMessage } from '../new-target.js';
import { TS_CODES } from '../../codes.js';
import { writtenText } from '../../written-context.js';
import { withSpan } from '../../span.js';
import { reportIntLitRange, retargetIntLitCtx } from '../../lit-coerce.js';
import { numericMismatch } from '../../numeric.js';
import { lowerUserCall } from '../expression-misc.js';
import { refusedCallsOf } from '../../function-askers.js';
import { refusalWithin } from '../../semantic.js';
import { mapTsTypeToShaderType, writesRefusedType, writesUndeclaredType } from '../../type-map.js';
import { storedTypeOf, storeKeys } from './inherited-keys.js';
import { lowerCopyCall } from './mutating.js';
import type { ParamProp, Receiver } from './model.js';
import { classFunctionOf, unparen } from './model.js';
import { ctorFnName } from '../../joined-names.js';
import { paramIrName } from '../held-parameters.js';
import { pushDiag } from './push-diag.js';
import { markInitializer } from './construction-marks.js';
import { selfRef } from './member-lookup.js';
import { emittedCallee } from '../../emitted-callee.js';
import { SELF } from '../../receiver-name.js';

export function zeroExprOf(type: ShaderType, scope: LoweringScope): Expr | undefined {
  switch (type.kind) {
    case 'scalar': {
      const k = typeKey(type);
      if (k === 'bool') return { op: 'lit', type: boolT, value: false };
      if (k === 'f32') return { op: 'lit', type: f32T, value: 0 };
      if (k === 'i32') return { op: 'lit', type: i32T, value: 0 };
      if (k === 'u32') return { op: 'lit', type: u32T, value: 0 };
      return undefined;
    }
    case 'vec': {
      const elem: Expr =
        type.elem === 'bool'
          ? { op: 'lit', type: boolT, value: false }
          : { op: 'lit', type: { f32: f32T, i32: i32T, u32: u32T }[type.elem], value: 0 };
      return { op: 'construct', type, args: Array.from({ length: type.n }, () => elem) };
    }
    case 'array': {
      if (type.size === undefined) return undefined;
      const elem = zeroExprOf(type.elem, scope);
      if (!elem) return undefined;
      return zeroArrayOf(type, elem);
    }
    case 'struct': {
      const decl = scope.structByName(type.name);
      if (!decl) return undefined;
      const args: Expr[] = [];
      for (const f of decl.fields) {
        const z = (args.length === 0 ? startTagOf(type) : undefined) ?? zeroExprOf(f.type, scope);
        if (!z) return undefined;
        args.push(z);
      }
      return { op: 'construct', type, args };
    }
    default:
      return undefined;
  }
}

function startsUndefined(type: ShaderType, scope: LoweringScope): boolean {
  if (type.kind === 'array') return startsUndefined(type.elem, scope);
  if (type.kind !== 'struct') return false;
  const held = isUnion(type) ? [] : (scope.structByName(type.name)?.fields ?? []);
  return startTagOf(type) !== undefined || held.some((f) => startsUndefined(f.type, scope));
}

export function ctorPrologue(
  receiver: Receiver,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const parts = ctorParts(receiver, scope, sourceFile, diagnostics);
  parts.storeHanded();
  return [...parts.prologue, ...parts.afterSuper, ...parts.afterBody];
}

export interface CtorParts {
  readonly prologue: Stmt[];
  readonly afterSuper: Stmt[];
  readonly afterBody: Stmt[];
  readonly storeHanded: () => void;
}

export function ctorParts(
  receiver: Receiver,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): CtorParts {
  const handed = new Map<Stmt, () => Stmt[]>();
  const prologue = ctorStart(receiver, scope, sourceFile, diagnostics, handed);
  const after = receiver.mode === 'inout' ? undefined : receiver.afterSuper;
  const afterSuper =
    after === undefined
      ? []
      : [
          ...initAssigns(after.mixed, receiver.type, scope, sourceFile, diagnostics),
          ...paramPropAssigns(
            after.paramProps,
            receiver.type,
            scope,
            sourceFile,
            diagnostics,
            handed,
          ),
          ...initAssigns(after.fieldInits, receiver.type, scope, sourceFile, diagnostics),
        ];
  const last = receiver.mode === 'inout' ? [] : (receiver.afterBody ?? []);
  return {
    prologue,
    afterSuper,
    afterBody: initAssigns(last, receiver.type, scope, sourceFile, diagnostics),
    storeHanded: () => {
      for (const list of [prologue, afterSuper])
        list.splice(0, list.length, ...list.flatMap((s) => handed.get(s)?.() ?? [s]));
    },
  };
}

function paramPropAssigns(
  props: readonly ParamProp[],
  type: ShaderType,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  handedStores: Map<Stmt, () => Stmt[]>,
): Stmt[] {
  return props.flatMap((p) => {
    const stored = storedTypeOf(type, p, scope);
    const place = (): Expr => ({
      op: 'member',
      type: stored,
      base: selfRef(type, scope),
      field: p.name,
    });
    const { handed } = p;
    if (handed === undefined) {
      const name = paramIrName(p.name, scope, scope.owner());
      return storeKeys(place, { op: 'param', type: p.type, name }, p.type, stored);
    }
    const slot: Stmt = { s: 'return' };
    handedStores.set(slot, () => {
      const value = scope.withSite(handed, () =>
        scope.lower.expression(handed, sourceFile, scope, diagnostics, p.type),
      );
      return value === undefined ? [] : storeKeys(place, value, p.type, stored);
    });
    return [slot];
  });
}

function initAssigns(
  inits: readonly FieldInit[],
  type: ShaderType,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const out: Stmt[] = [];
  for (const f of inits) {
    if (type.kind === 'struct' && scope.isWithheld(type.name, f.name)) continue;
    const stored = storedTypeOf(type, f, scope);
    const lowered = withTypeArguments(f.typeArguments, () =>
      scope.withSite(f.init, () =>
        scope.lower.expression(f.init, sourceFile, scope, diagnostics, f.type),
      ),
    );
    if (!lowered) {
      const owner = scope.owner();
      const isSaidLater = owner !== undefined && refusedCallsOf(owner).length > 0;
      if (
        !isSaidLater &&
        !diagnostics.some((d) => d.category === 'error') &&
        !refusalWithin(f.init)
      )
        pushDiag(
          diagnostics,
          sourceFile,
          f.init,
          `The initializer of "${f.name}" is not supported yet, and the field would start as zero ` +
            `without it: assign the field in a constructor.`,
          TS_CODES.UNSUPPORTED,
        );
      continue;
    }
    const retargeted = retargetIntLitCtx(lowered, f.init, f.type);
    const init =
      reportIntLitRange(retargeted, f.init, f.type, sourceFile, diagnostics) ?? retargeted;
    if (typeKey(init.type) !== typeKey(f.type)) {
      pushDiag(
        diagnostics,
        sourceFile,
        f.init,
        numericMismatch('assign', f.type, init.type),
        TS_CODES.TYPE_MISMATCH,
      );
      continue;
    }
    const target = (): Expr =>
      markInitializer({ op: 'member', type: stored, base: selfRef(type, scope), field: f.name }, f);
    out.push(...storeKeys(target, init, f.type, stored));
  }
  return out;
}

function ctorStart(
  receiver: Receiver,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  handed: Map<Stmt, () => Stmt[]>,
): Stmt[] {
  const self = scope.define(
    { kind: 'local', name: 'this', type: receiver.type, mutable: true, irName: SELF },
    false,
    receiver.mode === 'inout',
  );
  if (receiver.mode === 'inout') return [];
  const zero =
    zeroExprOf(receiver.type, scope) ??
    (startsUndefined(receiver.type, scope)
      ? zeroOfInner(receiver.type, (n) => scope.structByName(n))
      : undefined);
  const out: Stmt[] = [
    zero
      ? { s: 'var', name: irNameOf(self), type: receiver.type, init: zero }
      : { s: 'var', name: irNameOf(self), type: receiver.type },
  ];
  out.push(
    ...initAssigns(receiver.fieldInits, receiver.type, scope, sourceFile, diagnostics),
    ...paramPropAssigns(
      receiver.paramProps ?? [],
      receiver.type,
      scope,
      sourceFile,
      diagnostics,
      handed,
    ),
    ...initAssigns(receiver.ownInits ?? [], receiver.type, scope, sourceFile, diagnostics),
  );
  return out;
}

export function lowerThis(
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const b = scope.resolve('this');
  if (!b) {
    const cls = scope.staticClass();
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      cls !== undefined
        ? `In a static member, "this" is the class "${writtenOwner(cls, sourceFile)}", which is not a value. Name one of ` +
            `its statics through it, "this.K" or "this.f()".`
        : '"this" names a method\'s object; a static function and a top-level function have none.',
    );
    return undefined;
  }
  return b.kind === 'param'
    ? { op: 'param', type: b.type, name: irNameOf(b) }
    : { op: 'varref', type: b.type, name: irNameOf(b) };
}

const noConstructorMessage = (shown: string): string =>
  `"${shown}" has no constructor here; build it as an object literal, { field: value }.`;

function writesBoundType(node: NewExpression): boolean {
  const bound = currentTypeArguments();
  const writes = (type: Node): boolean =>
    (isIdentifier(type) && bound?.has(type.text) === true) || type.forEachChild(writes) === true;
  return node.typeArguments?.some(writes) === true;
}

export function lowerNew(
  node: NewExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  let flat: string;
  let shown: string;
  let written: string;
  if (unparen(node.expression).kind === SyntaxKind.ThisKeyword) {
    const cls = scope.resolve('this') === undefined ? scope.staticClass() : undefined;
    if (newRefusal(node, sourceFile) !== undefined) return undefined;
    if (cls === undefined) {
      pushDiag(diagnostics, sourceFile, node, thisObjectNewMessage(node));
      return undefined;
    }
    flat = cls;
    shown = writtenOwner(cls, sourceFile);
    written = cls;
  } else {
    const target = newTargetOf(node, sourceFile);
    if (target.kind !== 'class') return undefined;
    flat = target.flat;
    shown = unparen(node.expression).getText(sourceFile);
    written = writtenText(unparen(node.expression));
  }
  const instance = newInstanceName(node, flat, sourceFile);
  if (instance === undefined) {
    if (
      node.typeArguments?.some(
        (t) => writesUndeclaredType(t, sourceFile) || writesRefusedType(t, sourceFile),
      )
    )
      return undefined;
    const why = ambiguousNew(flat, written, sourceFile);
    if (why !== undefined) {
      pushDiag(diagnostics, sourceFile, node, why);
      return undefined;
    }
  }
  const name = instance ?? flat;
  const struct = scope.structByName(name);
  if (instance !== undefined && struct === undefined && writesBoundType(node)) {
    const args = (node.typeArguments ?? []).map((type) => {
      const mapped = mapTsTypeToShaderType(type, sourceFile, undefined);
      return mapped === undefined ? type.getText(sourceFile) : authorTypeText(mapped);
    });
    const built = `${node.expression.getText(sourceFile)}<${args.join(', ')}>`;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${node.getText(sourceFile)}" builds a "${built}" here, from a type parameter, ` +
        `and no other place of the file writes that type. A struct is collected before a type ` +
        `parameter has a value: write the type once, as "type Made = ${built};" (surface §32).`,
      TS_CODES.UNKNOWN_TYPE,
    );
  }
  if (struct === undefined) return undefined;
  const decl = emittedCallee(scope, ctorFnName(sourceFile, name));
  const cf = decl === undefined ? undefined : classFunctionOf(decl);
  if (decl === undefined || cf?.kind !== 'ctor') {
    if (
      !scope.isAbstractStruct(name) &&
      decl === undefined &&
      !scope.declarationRefused(ctorFnName(sourceFile, name))
    ) {
      pushDiag(diagnostics, sourceFile, node, noConstructorMessage(shown));
    }
    return undefined;
  }
  if (cf.node === undefined && (node.arguments?.length ?? 0) > 0) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" declares no constructor, so "new ${shown}()" takes no arguments, as it does in ` +
        `TypeScript. Declare a constructor to pass values, or write the fields: ` +
        `{ ${struct.fields.map((f) => `${f.name}: ...`).join(', ')} }.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const call =
    cf.takesFunctions !== undefined
      ? lowerCopyCall(node, cf, undefined, undefined, false, sourceFile, scope, diagnostics)
      : lowerUserCall(node, decl, sourceFile, scope, diagnostics, { shown: `new ${shown}` });
  return call?.op === 'call' ? withSpan(call, sourceFile, node) : call;
}
