import type { Node, ParameterDeclaration, SourceFile } from 'typescript/ast';
import { isArrowFunction, isIdentifier, isParameterDeclaration } from 'typescript/ast/is';
import { shiftParamDefaults } from '../param-defaults.js';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { voidT } from '../../../../core/ir/types.js';
import { capturedFactsOf, writeRules } from '../../binding-model.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { readAtCall } from '../../sequence/moved.js';
import {
  THIS_CAPTURE,
  irNameOf,
  type Binding,
  type CaptureKey,
  type FileFunctions,
  type LoweringScope,
} from '../../context.js';
import type { Receiver } from '../class-methods/model.js';
import { closureUse, functionAround, type ClosureUse } from '../closures.js';
import { nestView, noteThisOwner, thisOwnerOfCaptures, viewedCaptures } from '../capture-views.js';
import { CallersObject, isOuterThis, thisOwnerOf } from '../this-owner.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { variableRefused } from '../../refused-names.js';
import { unboundCaptureSentence } from './captured-later.js';
import { declaresFunction } from './declares-function.js';
import { push, type LocalFunction } from './model.js';
import { hiddenNames } from './hidden-names.js';
import { reachedCaptures } from './reached-captures.js';
import { noteCaptureCount } from '../../function-values/cells/requests.js';
import { SELF } from '../../receiver-name.js';

export interface Lifted {
  readonly fn: LocalFunction;
  readonly around: Around;
  readonly self: LiftedThis | undefined;
  readonly said?: TsCompilerDiagnostic[];
}

export interface LiftedThis {
  readonly receiver?: {
    readonly type: ShaderType;
    readonly mode: 'param' | 'inout';
    readonly superMethods?: ReadonlyMap<string, string> | undefined;
  };
  readonly staticOwner?: string;
  readonly staticSuper?: ReadonlyMap<string, string> | undefined;
  readonly bindsThis: boolean;
  readonly shown: string;
}

export interface CaptureBinding {
  readonly key: CaptureKey;
  readonly binding: Binding;
  readonly byName: boolean;
}

export function capturedName(key: Node | CallersObject): string {
  if (isOuterThis(key)) return 'this_';
  const n = (key as { name?: Node }).name;
  return n !== undefined && isIdentifier(n) ? n.text : '?';
}

export const thisInside = (self: LiftedThis | undefined, fn: Node): LiftedThis | undefined =>
  self === undefined ? undefined : { ...self, bindsThis: self.bindsThis && isArrowFunction(fn) };

export type Around = ReadonlyMap<Node, FuncDecl>;

export const handedParameters = (around: Around): Around =>
  new Map([...around].filter(([node]) => isParameterDeclaration(node)));

export const handedTargets = (
  targets: readonly { readonly param: ParameterDeclaration; readonly fn: FuncDecl }[],
): [Node, FuncDecl][] => targets.map((t) => [t.param, t.fn]);

export function liftCaptures(
  lifted: readonly Lifted[],
  callees: ReadonlyMap<string, FuncDecl>,
  file: FileFunctions,
): void {
  const isLocalFunction = declaresFunction;
  const handedTo = (l: Lifted, param: Node): FuncDecl | undefined =>
    isParameterDeclaration(param) ? l.around.get(param) : undefined;
  const capturesOf = (fn: FuncDecl | undefined): readonly CaptureKey[] =>
    fn === undefined ? [] : (file.captures.get(fn.name) ?? []);
  const at = new Map<FuncDecl, Map<Node, Lifted>>();
  for (const l of lifted) {
    const owner = callees.get(l.fn.ownerName);
    if (owner === undefined) continue;
    let mine = at.get(owner);
    if (mine === undefined) at.set(owner, (mine = new Map()));
    mine.set(l.fn.decl, l);
  }
  const byDecl = new Map<Node, Lifted>(lifted.map((l) => [l.fn.decl, l]));
  const keys = new Map<Lifted, CaptureKey[]>();
  const uses = new Map<Lifted, ClosureUse>();
  for (const l of lifted) {
    const use = closureUse(l.fn.node, isLocalFunction);
    uses.set(l, use);
    const mine: CaptureKey[] = use.captures.map((c) => c.decl);
    if (use.usesThis && l.self?.bindsThis === true && l.self.receiver !== undefined) {
      mine.unshift(THIS_CAPTURE);
    }
    keys.set(l, mine);
  }
  for (const l of lifted) {
    noteThisOwner(file, l.fn.stub.name, l.fn.node);
    nestView(file, l.fn.stub.name, l.fn.ownerName);
  }
  const thisKey = (callee: string | undefined, from: Lifted): CaptureKey => {
    const owner = callee === undefined ? undefined : thisOwnerOfCaptures(file, callee);
    const own = thisOwnerOf(from.fn.node);
    const isMine = own === undefined ? owner instanceof CallersObject : owner === own;
    return owner === undefined || isMine ? THIS_CAPTURE : owner;
  };
  for (let grew = true; grew;) {
    grew = false;
    for (const l of lifted) {
      const mine = keys.get(l)!;
      for (const g of uses.get(l)!.calls) {
        const target = handedTo(l, g);
        let theirs: readonly CaptureKey[] | undefined;
        const viewed =
          target === undefined ? undefined : viewedCaptures(file, l.fn.stub.name, target.name);
        if (target !== undefined) {
          theirs = viewed ?? capturesOf(target);
        } else if (isParameterDeclaration(g)) {
          theirs = [g];
        } else {
          const around = functionAround(g);
          const owner = around === undefined ? undefined : l.around.get(around);
          const callee = owner === undefined ? byDecl.get(g) : at.get(owner)?.get(g);
          if (callee !== undefined) theirs = keys.get(callee)!;
          else if (around !== undefined) {
            const own = thisOwnerOf(l.fn.node);
            theirs = reachedCaptures(g, (param) => capturesOf(handedTo(l, param))).map((k) =>
              k === own ? THIS_CAPTURE : k,
            );
          } else continue;
        }
        const callee = target?.name ?? byDecl.get(g)?.fn.stub.name;
        for (const key of theirs) {
          const k = key === THIS_CAPTURE && viewed === undefined ? thisKey(callee, l) : key;
          if (mine.includes(k)) continue;
          if (k === THIS_CAPTURE) {
            if (l.self?.receiver === undefined && handedParameters(l.around).size === 0) continue;
            mine.unshift(k);
          } else {
            mine.push(k);
          }
          grew = true;
        }
      }
    }
  }
  for (const l of lifted) {
    const mine = keys.get(l)!;
    if (mine.length === 0) continue;
    const stub = l.fn.stub;
    const hiddenName = hiddenNames(stub.params, callees);
    const hidden: FuncDecl['params'][number][] = mine.map((k) => {
      if (k === THIS_CAPTURE) {
        const r = l.self?.receiver;
        if (r === undefined) return { name: SELF, type: voidT };
        return {
          name: SELF,
          type: r.type,
          ...(r.mode === 'inout' ? { mode: 'inout' as const } : {}),
        };
      }
      return { name: hiddenName(capturedName(k)), type: voidT };
    });
    (stub as { params: FuncDecl['params'] }).params = [...hidden, ...stub.params];
    shiftParamDefaults(stub, hidden.length);
    file.captures.set(stub.name, mine);
    if (mine.includes(THIS_CAPTURE) && thisOwnerOf(l.fn.node) === undefined)
      noteThisOwner(file, stub.name, new CallersObject());
  }
}

export function captureBindings(
  l: Lifted,
  file: FileFunctions,
): { captures: CaptureBinding[]; receiver: Receiver | undefined } | undefined {
  const keys = file.captures.get(l.fn.stub.name) ?? [];
  const captures: CaptureBinding[] = [];
  let receiver: Receiver | undefined;
  for (const [i, k] of keys.entries()) {
    const param = l.fn.stub.params[i]!;
    if (k === THIS_CAPTURE && l.self?.receiver === undefined) {
      const around = functionAround(l.fn.node);
      const owner = around === undefined ? undefined : l.around.get(around);
      const of = owner === undefined ? undefined : file.declared.get(owner)?.get(k);
      if (of === undefined) return undefined;
      (param as { type: ShaderType }).type = of.type;
      captures.push({
        key: k,
        byName: false,
        binding: { kind: 'param', name: SELF, type: of.type, mutable: true },
      });
      continue;
    }
    if (k === THIS_CAPTURE) {
      const self = l.self!;
      const r = self.receiver!;
      if (self.bindsThis) {
        receiver = {
          type: r.type,
          mode: r.mode,
          fieldInits: [],
          shown: self.shown,
          ...(r.superMethods !== undefined ? { superMethods: r.superMethods } : {}),
        };
      } else {
        captures.push({
          key: k,
          byName: false,
          binding: { kind: 'param', name: SELF, type: r.type, mutable: r.mode === 'inout' },
        });
      }
      continue;
    }
    const around = isOuterThis(k) ? undefined : functionAround(k);
    const declaring = around === undefined ? undefined : l.around.get(around);
    if (declaring === undefined) {
      const here = functionAround(l.fn.node);
      const owner = here === undefined ? undefined : l.around.get(here);
      const held = owner === undefined ? undefined : file.declared.get(owner)?.get(k);
      if (held === undefined) return undefined;
      (param as { type: ShaderType }).type = held.type;
      const heldRef = param as { mode?: 'inout' };
      const root = writeRules(held);
      captures.push({
        key: k,
        byName: true,
        binding: {
          kind: 'param',
          name: capturedName(k),
          type: held.type,
          ...capturedFactsOf(root),
          irName: param.name,
          capture: {
            of: root,
            byRef: () => {
              heldRef.mode = 'inout';
            },
          },
        },
      });
      continue;
    }
    const of = file.declared.get(declaring)?.get(k);
    if (of === undefined) return undefined;
    (param as { type: ShaderType }).type = of.type;
    const writable = param as { mode?: 'inout' };
    captures.push({
      key: k,
      byName: true,
      binding: {
        kind: 'param',
        name: capturedName(k),
        type: of.type,
        ...capturedFactsOf(of),
        irName: param.name,
        capture: {
          of,
          byRef: () => {
            writable.mode = 'inout';
          },
        },
      },
    });
  }
  return { captures, receiver };
}

export const unheldThis = (shown: string): string =>
  `${shown} reads the "this" of the method around it, and the function that calls it here ` +
  `does not hold that object. That is not supported yet (change 0166, deviation D-11).`;

export function captureArguments(
  callee: FuncDecl,
  written: string,
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr[] | undefined {
  const out: Expr[] = [];
  noteCaptureCount(callee.name, scope.capturesOf(callee.name).length);
  for (const [i, k] of scope.capturesOf(callee.name).entries()) {
    const b =
      scope.bindingOfDeclaration(k) ?? (k === THIS_CAPTURE ? scope.resolve('this') : undefined);
    if (b === undefined) {
      if (
        k !== THIS_CAPTURE &&
        !isOuterThis(k) &&
        k.getSourceFile() === sourceFile &&
        k.end <= node.pos &&
        variableRefused(k, sourceFile, diagnostics)
      ) {
        return undefined;
      }
      const name = k === THIS_CAPTURE ? 'this' : capturedName(k);
      push(
        diagnostics,
        sourceFile,
        node,
        k !== THIS_CAPTURE && isOuterThis(k)
          ? unheldThis(`"${written}"`)
          : unboundCaptureSentence(written, name, k === THIS_CAPTURE ? undefined : k, node),
        TS_CODES.UNKNOWN_NAME,
      );
      return undefined;
    }
    const param = callee.params[i]!;
    if (param.type.kind === 'void') (param as { type: ShaderType }).type = b.type;
    const op = b.kind === 'param' ? 'param' : 'varref';
    out.push(readAtCall({ op, type: b.type, name: irNameOf(b) }));
  }
  return out;
}

export function propagateCaptureRefs(
  stubs: readonly FuncDecl[],
  callees: ReadonlyMap<string, FuncDecl>,
  file: FileFunctions,
): void {
  for (let grew = true; grew;) {
    grew = false;
    for (const stub of stubs) {
      const count = file.captures.get(stub.name)?.length ?? 0;
      if (count === 0) continue;
      const hidden = new Map(stub.params.slice(0, count).map((p) => [p.name, p]));
      const visit = (e: Expr): void => {
        if (e.op !== 'call') return;
        const callee = callees.get(e.fn);
        if (callee === undefined || !file.captures.has(e.fn)) return;
        callee.params.forEach((p, i) => {
          if (p.mode !== 'inout') return;
          const a = e.args[i];
          if (a === undefined || (a.op !== 'param' && a.op !== 'varref')) return;
          const mine = hidden.get(a.name) as { mode?: 'inout' } | undefined;
          if (mine === undefined || mine.mode === 'inout') return;
          mine.mode = 'inout';
          grew = true;
        });
      };
      for (const st of stub.body) eachStmtExpr(st, (e) => eachExpr(e, visit));
    }
  }
}
