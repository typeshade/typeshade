import type { Expr, FuncDecl, SourceSpan, Stmt } from '../ir/index.js';
import { mapChildren } from '../ir/visit.js';
import { cycleOf } from '../passes/recursion.js';
import { isChoiceCall } from './operations.js';
import { keyOf, type Marked, type MarkedProgram, type Origin } from './origins.js';

export type Owner = string;

export const NO_LINE: Owner = '';

export const ownerFor = (f: FuncDecl | undefined): Owner =>
  f?.span === undefined ? NO_LINE : keyOf(f.span);

export interface Owners {
  readonly ofFunction: (f: FuncDecl) => Owner;
  readonly ofStatement: (s: Stmt) => Owner;
  readonly ofExpression: (e: Expr, around: Owner) => Owner;
}

const childrenOf = (e: Expr): readonly Expr[] => {
  const out: Expr[] = [];
  mapChildren(e, (c) => {
    out.push(c);
    return c;
  });
  return out;
};

function valueOf(s: Stmt): Expr | undefined {
  switch (s.s) {
    case 'let':
    case 'assign':
    case 'assignOp':
    case 'call':
    case 'return':
      return s.expr;
    case 'var':
      return s.init;
    case 'if':
      return s.arms[0]?.cond;
    case 'switch':
      return s.scrut;
    default:
      return undefined;
  }
}

export function functionAround(program: MarkedProgram): (at: SourceSpan) => FuncDecl | undefined {
  const functions = program.written
    .flatMap((f) => (f.span === undefined ? [] : [{ f: program.originOf(f)!.fn, span: f.span }]))
    .sort((a, b) => a.span.length - b.span.length);
  return (at) =>
    functions.find(
      ({ span: s }) => s.file === at.file && s.start <= at.start && at.start < s.start + s.length,
    )?.f;
}

const isMadeFromABranch = (node: Marked, { form }: Origin): boolean => {
  if (!('op' in node)) return false;
  if (node.op === 'select') return form.from === 'statement';
  return node.op === 'call' && isChoiceCall(node) && form.from !== undefined;
};

export function ownersIn(program: MarkedProgram): Owners {
  const around = functionAround(program);
  const traced = (node: Marked): Owner | undefined => {
    const origin = program.originOf(node);
    if (origin === undefined || isMadeFromABranch(node, origin)) return undefined;
    if (origin.fn.span !== undefined) return keyOf(origin.fn.span);
    const inRecursion = cycleOf(origin.fn) !== undefined;
    return inRecursion && origin.writtenIn !== undefined
      ? ownerFor(around(origin.writtenIn))
      : NO_LINE;
  };
  const onlyOwners = new WeakMap<Expr, { readonly owner: Owner | undefined }>();
  const onlyOwnerInside = (e: Expr): Owner | undefined => {
    const known = onlyOwners.get(e);
    if (known !== undefined) return known.owner;
    const inside = new Set(childrenOf(e).flatMap((c) => traced(c) ?? onlyOwnerInside(c) ?? []));
    const owner = inside.size === 1 ? [...inside][0] : undefined;
    onlyOwners.set(e, { owner });
    return owner;
  };
  const ofValue = (e: Expr): Owner | undefined => traced(e) ?? onlyOwnerInside(e);
  return {
    ofFunction: (f) => traced(f) ?? NO_LINE,
    ofStatement: (s) => {
      const value = valueOf(s);
      return traced(s) ?? (value && ofValue(value)) ?? NO_LINE;
    },
    ofExpression: (e, around) => ofValue(e) ?? around,
  };
}
