import type { Expr, FuncDecl, SourceSpan, Stmt } from '../ir/index.js';
import { mapChildren } from '../ir/visit.js';
import { cycleOf } from '../passes/recursion.js';
import { keyOf, type Marked, type MarkedProgram } from './origins.js';

export type Owner = string;

export const NO_LINE: Owner = '';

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

function innermostFunction(program: MarkedProgram): (at: SourceSpan) => Owner {
  const spans = program.written.flatMap(({ span }) => (span === undefined ? [] : [span]));
  return (at) => {
    const around = spans.filter(
      (s) => s.file === at.file && s.start <= at.start && at.start < s.start + s.length,
    );
    const inner = around.sort((a, b) => a.length - b.length)[0];
    return inner === undefined ? NO_LINE : keyOf(inner);
  };
}

export function ownersIn(program: MarkedProgram): Owners {
  const functionAround = innermostFunction(program);
  const traced = (node: Marked): Owner | undefined => {
    const origin = program.originOf(node);
    if (origin === undefined) return undefined;
    if (origin.fn.span !== undefined) return keyOf(origin.fn.span);
    const inRecursion = cycleOf(origin.fn) !== undefined;
    return inRecursion && origin.writtenIn !== undefined
      ? functionAround(origin.writtenIn)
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
