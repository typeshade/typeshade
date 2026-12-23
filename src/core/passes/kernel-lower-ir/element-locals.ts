import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { kernelWorkgroups } from '../../kernel-workgroup.js';
import { proveKernels, type KernelProof } from '../parallel-loop.js';
import { copyPaysOff, holdsPlainWords } from './element-cost.js';
import { declaredNames } from './names.js';
import { rangeOf } from './loop-range.js';
import type { RespelledKernel } from './respell-locals.js';
import type { ForStmt } from './types.js';
import { isRuntimeArray, mapBlock, mapStmt, placeRoot, writesThroughCall } from './walk.js';
import { mapExpr } from '../opt/ir-transform.js';
import { integerCastOf } from '../../ir/cast-of.js';

interface Bank {
  readonly name: string;
  readonly counter: string;
  readonly element: Expr;
}

const isNamed = (e: Expr, name: string): boolean =>
  (e.op === 'varref' || e.op === 'param') && e.name === name;

const isElement = (e: Expr, bank: Bank): boolean =>
  e.op === 'index' && isNamed(e.base, bank.name) && isNamed(e.idx, bank.counter);

function countOf(s: Stmt, matches: (e: Expr) => boolean): number {
  let n = 0;
  const visit = (st: Stmt): void =>
    eachStmtExpr(
      st,
      (e) =>
        eachExpr(e, (x) => {
          if (matches(x)) n++;
        }),
      visit,
    );
  visit(s);
  return n;
}

const readsOnlyTheElement = (s: Stmt, bank: Bank): boolean =>
  countOf(s, (e) => isNamed(e, bank.name)) === countOf(s, (e) => isElement(e, bank));

function boundIsLengthOf(bound: Expr, name: string): boolean {
  if (bound.op !== 'call' || bound.args.length !== 1) return false;
  if (bound.fn === 'arrayLength') return isNamed(bound.args[0]!, name);
  return integerCastOf(bound) !== undefined && boundIsLengthOf(bound.args[0]!, name);
}

function countsEachIndexOf(loop: ForStmt, name: string): boolean {
  const range = rangeOf(loop);
  return (
    range !== undefined &&
    range.cop === '<' &&
    range.start.op === 'lit' &&
    typeof range.start.value === 'number' &&
    range.start.value >= 0 &&
    boundIsLengthOf(range.bound, name)
  );
}

function banksOf(f: FuncDecl, loop: ForStmt, verdict: KernelProof['loops'][number]): Bank[] {
  if (!verdict.ok || loop.counted === undefined) return [];
  if (verdict.writes.some((w) => w.kind === 'append')) return [];
  const counter = loop.counted.name;
  return f.params.flatMap((p): Bank[] => {
    if (!isRuntimeArray(p.type) || p.type.kind !== 'array') return [];
    const elem = p.type.elem;
    const bank: Bank = {
      name: p.name,
      counter,
      element: {
        op: 'index',
        type: elem,
        base: { op: 'param', type: p.type, name: p.name },
        idx: { op: 'varref', type: rangeOf(loop)?.type ?? elem, name: counter },
      },
    };
    const owned =
      elem.kind === 'struct' &&
      countsEachIndexOf(loop, p.name) &&
      loop.body.every((s) => readsOnlyTheElement(s, bank)) &&
      f.params.every(
        (q) =>
          q === p ||
          q.type.kind !== 'array' ||
          q.type.elem.kind !== 'struct' ||
          q.type.elem.name !== elem.name,
      );
    return owned ? [bank] : [];
  });
}

function leavesTheKernelLoop(loop: ForStmt): boolean {
  let leaves = false;
  const visit = (s: Stmt): void => {
    if (s.s === 'return' || s.s === 'discard' || s.s === 'raw' || s.s === 'placeholder')
      leaves = true;
    eachStmtExpr(s, () => {}, visit);
  };
  visit(loop);
  return leaves;
}

function writesTheElement(s: Stmt, bank: Bank, m: ModuleDecl): boolean {
  let writes = writesThroughCall(s, bank.name, m);
  const visit = (st: Stmt): void => {
    if ((st.s === 'assign' || st.s === 'assignOp') && isNamed(placeRoot(st.target), bank.name))
      writes = true;
    eachStmtExpr(st, () => {}, visit);
  };
  visit(s);
  return writes;
}

function holdElement(loop: ForStmt, bank: Bank, name: string): Stmt[] {
  const local: Expr = { op: 'varref', type: bank.element.type, name };
  const inLocal = (e: Expr): Expr => mapExpr(e, (x) => (isElement(x, bank) ? local : x));
  return [
    { s: 'var', name, type: bank.element.type, init: bank.element },
    mapStmt(loop, inLocal),
    { s: 'assign', target: bank.element, expr: local },
  ];
}

export function withElementLocals(
  f: FuncDecl,
  m: ModuleDecl,
  proof: KernelProof,
): RespelledKernel | undefined {
  if (proof.shape !== undefined || proof.loops.some((v) => !v.ok)) return undefined;
  const taken = declaredNames(m);
  const fresh = (bank: Bank): string => {
    let n = 0;
    while (taken.has(`${bank.name}_e${String(n)}`)) n++;
    const name = `${bank.name}_e${String(n)}`;
    taken.add(name);
    return name;
  };
  let held = 0;
  let at = 0;
  const body = f.body.map((outer): Stmt => {
    if (outer.s !== 'for') return outer;
    const banks = banksOf(f, outer, proof.loops[at++]!).filter((b) =>
      holdsPlainWords(b.element.type, m),
    );
    if (banks.length === 0) return outer;
    const inner = (s: Stmt): Stmt[] | undefined => {
      if (s.s !== 'for') return undefined;
      return banks.reduce<Stmt[]>(
        (out, bank) =>
          out.flatMap((st) => {
            if (st.s !== 'for' || leavesTheKernelLoop(st)) return [st];
            if (!writesTheElement(st, bank, m)) return [st];
            if (!copyPaysOff(st, (e) => isElement(e, bank), bank.element.type, m)) return [st];
            held++;
            return holdElement(st, bank, fresh(bank));
          }),
        [s],
      );
    };
    return { ...outer, body: mapBlock(outer.body, inner) };
  });
  if (held === 0) return undefined;
  const fn: FuncDecl = { ...f, body };
  const workgroup = kernelWorkgroups.get(f);
  if (workgroup !== undefined) kernelWorkgroups.set(fn, workgroup);
  const module: ModuleDecl = { ...m, funcs: m.funcs.map((x) => (x === f ? fn : x)) };
  const proved = proveKernels(module).find((p) => p.fn === f.name);
  if (proved === undefined || proved.shape !== undefined || proved.loops.some((v) => !v.ok))
    return undefined;
  return { fn, module, proof: proved, authored: new Map() };
}
