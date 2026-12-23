import type { FuncDecl, Stmt } from '../../ir/index.js';

type ForStmt = Extract<Stmt, { s: 'for' }>;

const CYCLE = Symbol('the functions that this one runs, as written');
const LOOP = Symbol('the loop that this one keeps, as written');

interface Written {
  readonly [CYCLE]?: readonly FuncDecl[];
  readonly [LOOP]?: ForStmt;
}

export const runsCycle = (machine: FuncDecl, members: readonly FuncDecl[]): FuncDecl =>
  Object.assign(machine, { [CYCLE]: members });

export const keepsLoop = (kept: ForStmt, written: ForStmt): ForStmt =>
  Object.assign(kept, { [LOOP]: written });

export const cycleOf = (f: FuncDecl): readonly FuncDecl[] | undefined => (f as Written)[CYCLE];

export const writtenLoopOf = (s: ForStmt): ForStmt | undefined => (s as Written)[LOOP];

export function hasMachineShape(f: FuncDecl): boolean {
  const [stack, state, loop, ...rest] = f.body;
  return (
    f.span === undefined &&
    f.params.length === 1 &&
    stack?.s === 'var' &&
    state?.s === 'var' &&
    state.init?.op === 'param' &&
    loop?.s === 'for' &&
    loop.cond.op === 'lit' &&
    loop.body.length === 1 &&
    loop.body[0]!.s === 'switch' &&
    rest.length === 0
  );
}

export const cycleMembers = (funcs: readonly FuncDecl[]): readonly FuncDecl[] =>
  funcs.flatMap((f) => cycleOf(f) ?? []);
