// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { ForStatement, Node, SourceFile } from 'typescript/ast';
import {
  findAncestor,
  isForStatement,
  isIterationStatement,
  isParameterDeclaration,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../core/ir/types.js';
import {
  THIS_CAPTURE,
  irNameOf,
  type Binding,
  type CaptureKey,
  type LoweringScope,
} from '../context.js';
import { CallersObject, isOuterThis } from '../lower/this-owner.js';
import { optionalInner } from '../optional/registry.js';
import { capturedName } from '../lower/local-functions/captures.js';
import { writesOf } from '../object-classes/captures.js';
import { cellIndexName } from './cells/index-names.js';
import {
  isIndexed,
  noteCopy,
  noteHolder,
  noteIndexed,
  type Holder,
  type SharedCapture,
} from './cells/requests.js';
import { cellableKinds } from './captured.js';
import { holdsItself } from './held-types.js';
import { isValueType } from '../object-type.js';
import type { CaptureSlot } from './state.js';

export function counterLoopOf(key: Node): ForStatement | undefined {
  if (!isVariableDeclaration(key) || !isVariableDeclarationList(key.parent)) return undefined;
  const loop = key.parent.parent;
  return isForStatement(loop) && loop.initializer === key.parent ? loop : undefined;
}

export const writtenInBody = (key: Node, loop: ForStatement): boolean =>
  writesOf(key).some((w) => findAncestor(w, (a) => a === loop.statement) !== undefined);

export const writtenInLoop = (key: Node): boolean =>
  writesOf(key).some((w) => findAncestor(w, (a) => isIterationStatement(a, false)) !== undefined);

export const isHanded = (key: CaptureKey, scope: LoweringScope): boolean =>
  scope.capturesOf(scope.owner()?.name ?? '').includes(key);

export function sharedBinding(key: CaptureKey, scope: LoweringScope): Binding | undefined {
  const b = bindingSharedBy(key, scope);
  return b !== undefined && cellableKinds.has(b.type.kind) ? b : undefined;
}

function bindingSharedBy(key: CaptureKey, scope: LoweringScope): Binding | undefined {
  if (scope.owner() === undefined) return undefined;
  if (key === THIS_CAPTURE) {
    const self = scope.bindingOfDeclaration(key) ?? scope.resolve('this');
    return self !== undefined && !isValueType(self.type) ? self : undefined;
  }
  if (isOuterThis(key)) return undefined;
  const b = scope.bindingOfDeclaration(key);
  if (b === undefined) return undefined;
  if (b.capture !== undefined || isHanded(key, scope)) return b;
  return isParameterDeclaration(key) && !isValueType(b.type) ? b : undefined;
}

export const isFixedSize = (type: ShaderType): boolean => {
  const inner = optionalInner(type);
  if (inner !== undefined) return isFixedSize(inner);
  return type.kind === 'struct' || type.kind !== 'array' || type.size !== undefined;
};

export function holdShared(
  binding: Binding,
  value: Expr,
  key: CaptureKey,
  changed: boolean,
  at: { readonly node: Node; readonly shown: Holder; readonly structName: string },
  sourceFile: SourceFile,
  scope: LoweringScope,
): { readonly value: Expr; readonly slot: CaptureSlot } {
  const owner = scope.owner()!.name;
  const irName = irNameOf(binding);
  const capture: SharedCapture = {
    owner,
    irName,
    type: binding.type,
    site: key === THIS_CAPTURE || key instanceof CallersObject ? at.node : key,
    shown: at.shown,
    name: key === THIS_CAPTURE ? 'this' : capturedName(key),
  };
  const copied =
    !changed &&
    !isIndexed(sourceFile, owner, irName) &&
    !isValueType(binding.type) &&
    !holdsItself([value], at.structName, sourceFile, (n) => scope.structByName(n));
  if (copied) {
    noteCopy(capture);
    return { value, slot: { type: value.type } };
  }
  noteHolder(capture.site, at.shown);
  noteIndexed(capture);
  return {
    value: { op: 'varref', type: u32T, name: cellIndexName(irName) },
    slot: { type: u32T, cell: binding.type },
  };
}
