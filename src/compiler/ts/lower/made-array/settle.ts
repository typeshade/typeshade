// Implements: Rule 8.23 (docs/language-design.md; traced in reqs/).
import type { Identifier, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { u32T, voidT } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { makeDiagnostic } from '../../diagnostic.js';
import { countPushedLengths, pushedParams } from '../kernel-push.js';
import { lengthFromHost } from './length.js';
import {
  madeLoweringOf,
  nodesSaidOnce,
  setMadeArray,
  type UnreadLoop,
  type GrownTerm,
  type MadeLowering,
  type MadeShare,
  type MadeSource,
} from './registry.js';
import { indexMoves } from './moved-index.js';
import { markWrites, sourceOf, writtenOf } from './written.js';
import { hostReadable, notKnown, readersOf, type Readable } from './readable.js';
import { grownCapacity } from './capacity.js';

function withoutResult(body: readonly Stmt[], param: string, result?: Expr): Stmt[] {
  const inner = (b: readonly Stmt[]): Stmt[] => withoutResult(b, param, result);
  return body.map((st): Stmt => {
    switch (st.s) {
      case 'return':
        return st.expr?.op === 'param' && st.expr.name === param
          ? {
              s: 'return',
              ...(result !== undefined ? { expr: result } : {}),
              ...(st.span !== undefined ? { span: st.span } : {}),
            }
          : st;
      case 'if':
        return {
          ...st,
          arms: st.arms.map((a) => ({ ...a, body: inner(a.body) })),
          ...(st.elseBody !== undefined ? { elseBody: inner(st.elseBody) } : {}),
        };
      case 'for':
        return { ...st, body: inner(st.body) };
      case 'switch':
        return {
          ...st,
          cases: st.cases.map((c) => ({ ...c, body: inner(c.body) })),
          ...(st.defaultBody !== undefined ? { defaultBody: inner(st.defaultBody) } : {}),
        };
      default:
        return st;
    }
  });
}

function readable(
  stub: FuncDecl,
  made: MadeLowering,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
):
  | {
      readonly r: Readable;
      readonly length?: Expr;
      readonly capacity?: readonly GrownTerm[];
      readonly unread?: UnreadLoop;
      readonly open?: true;
    }
  | undefined {
  const r = readersOf(stub, made.param);
  if (made.grown === true) {
    const capacity = grownCapacity(stub, made, r, sourceFile, diagnostics);
    if (capacity === undefined) return undefined;
    return {
      r,
      ...(capacity.open === true || capacity.unread !== undefined
        ? {}
        : { capacity: capacity.terms }),
      ...(capacity.open === true ? { open: true as const } : {}),
      ...(capacity.unread !== undefined ? { unread: capacity.unread } : {}),
    };
  }
  if (!hostReadable(made.length, r)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        made.lengthNode,
        notKnown(`"${made.form}" takes its length from "${made.lengthText}", which`),
        TS_CODES.UNSUPPORTED,
      ),
    );
    return undefined;
  }
  if (made.fill !== undefined && !hostReadable(made.fill, r)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        made.fillNode,
        notKnown(`The value "${made.form}" fills its array with`, true),
        TS_CODES.UNSUPPORTED,
      ),
    );
    return undefined;
  }
  return { r, length: made.length };
}

function quietRepeats(
  stub: FuncDecl,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  for (const node of nodesSaidOnce(stub)) {
    const start = node.getStart(sourceFile);
    const at = diagnostics.flatMap((d, i) => (d.start === start ? [i] : []));
    for (const i of at.slice(1).reverse()) diagnostics.splice(i, 1);
  }
}

function sharing(
  stub: FuncDecl,
  made: MadeLowering,
  count: string,
  r: Readable,
  funcs: readonly FuncDecl[],
): { share?: MadeShare; written?: string; fillFrom?: MadeSource } {
  if (made.element.kind !== 'struct') return {};
  if (made.grown === true) return made.pushedOne === true ? { share: 'every' } : {};
  const from = made.fill === undefined ? undefined : sourceOf(made.fill, r.lets);
  const fillFrom = from === undefined ? {} : { fillFrom: from };
  const lengths: Expr[] = [made.length, { op: 'param', type: u32T, name: count }];
  const written = writtenOf(stub, made.param, lengths);
  if (written === 'every') return {};
  if (written === 'none') return { share: 'every', ...fillFrom };
  return {
    share: 'unwritten',
    written: markWrites(stub, made.param, indexMoves(funcs)),
    ...fillFrom,
  };
}

export function settleMadeArray(
  stub: FuncDecl,
  funcs: readonly FuncDecl[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  quietRepeats(stub, sourceFile, diagnostics);
  const made = madeLoweringOf(stub);
  if (made === undefined || stub.ret.kind !== 'array') return;
  (stub as { body: readonly Stmt[] }).body = countPushedLengths(stub.body, pushedParams(stub.body));
  const read = readable(stub, made, sourceFile, diagnostics);
  if (read === undefined) return;
  const prelude = stub.body.filter((st) => st.s === 'let' && read.r.needed.has(st.name));
  const param = stub.params.find((p) => p.name === made.param)!;
  const pushed: Expr | undefined =
    made.grown === true
      ? {
          op: 'call',
          type: u32T,
          fn: 'pushCount',
          args: [{ op: 'param', type: param.type, name: param.name }],
        }
      : undefined;
  (stub as { body: readonly Stmt[] }).body = withoutResult(stub.body, made.param, pushed);
  (stub as { ret: FuncDecl['ret'] }).ret = pushed === undefined ? voidT : u32T;
  const count = lengthFromHost(stub, made.param, made.grown === true);
  const shared = sharing(stub, made, count, read.r, funcs);
  setMadeArray(stub, {
    ...shared,
    param: made.param,
    count,
    shown: (made.decl.name as Identifier).text,
    element: made.element,
    ...(read.length !== undefined ? { length: read.length } : {}),
    ...(read.capacity !== undefined ? { capacity: read.capacity } : {}),
    ...(read.unread !== undefined ? { unread: read.unread } : {}),
    ...(read.open === true ? { open: true as const } : {}),
    ...(made.fill !== undefined ? { fill: made.fill } : {}),
    ...(made.grown === true ? { grown: true as const } : {}),
    prelude,
    form: made.form,
    lengthText: made.lengthText,
  });
}
