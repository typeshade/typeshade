import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../ir/visit.js';
import type { ForStmt } from './types.js';

const MAX_LOCAL_WORDS = 256;
const ASSUMED_TRIPS = 8;
const WORDS_OF_A_DOUBLE = 2;

function wordsOf(t: ShaderType, m: ModuleDecl): number | undefined {
  switch (t.kind) {
    case 'scalar':
      return 1;
    case 'f64':
      return WORDS_OF_A_DOUBLE;
    case 'vec':
      return t.n;
    case 'vec64':
      return t.n * WORDS_OF_A_DOUBLE;
    case 'mat':
      return t.cols * t.rows * (t.elem === 'f64' ? WORDS_OF_A_DOUBLE : 1);
    case 'array': {
      const elem = wordsOf(t.elem, m);
      return elem === undefined || typeof t.size !== 'number' || t.sizeOverride !== undefined
        ? undefined
        : elem * t.size;
    }
    case 'struct': {
      const fields = m.structs.find((s) => s.name === t.name)?.fields;
      if (fields === undefined) return undefined;
      let sum = 0;
      for (const field of fields) {
        const words = wordsOf(field.type, m);
        if (words === undefined) return undefined;
        sum += words;
      }
      return sum;
    }
    default:
      return undefined;
  }
}

export function holdsPlainWords(t: ShaderType, m: ModuleDecl): boolean {
  const words = wordsOf(t, m);
  return words !== undefined && words <= MAX_LOCAL_WORDS;
}

function pathBelow(e: Expr, isRoot: (e: Expr) => boolean): string | undefined {
  if (isRoot(e)) return '';
  if (e.op !== 'member' && e.op !== 'index') return undefined;
  const base = pathBelow(e.base, isRoot);
  if (base === undefined) return undefined;
  return `${base}.${e.op === 'member' ? e.field : '[]'}`;
}

interface Touched {
  readonly words: Map<string, number>;
  readonly m: ModuleDecl;
}

function touchIn(
  body: readonly Stmt[],
  isRoot: (e: Expr) => boolean,
  prefix: string,
  into: Touched,
): void {
  const inExpr = (e: Expr): void => {
    const path = pathBelow(e, isRoot);
    if (path !== undefined) {
      into.words.set(prefix + path, wordsOf(e.type, into.m) ?? 1);
      return;
    }
    const callee: FuncDecl | undefined =
      e.op === 'call' ? into.m.funcs.find((g) => g.name === e.fn) : undefined;
    if (e.op !== 'call' || callee === undefined) {
      mapChildren(e, (c) => {
        inExpr(c);
        return c;
      });
      return;
    }
    e.args.forEach((arg, i) => {
      const passed = pathBelow(arg, isRoot);
      const param = callee.params[i];
      if (passed === undefined || param?.mode !== 'inout') {
        inExpr(arg);
        return;
      }
      const isParam = (x: Expr): boolean =>
        (x.op === 'param' || x.op === 'varref') && x.name === param.name;
      touchIn(callee.body, isParam, prefix + passed, into);
    });
  };
  const visit = (s: Stmt): void => eachStmtExpr(s, inExpr, visit);
  body.forEach(visit);
}

function touchesInEveryTrip(loop: ForStmt, isElement: (e: Expr) => boolean): boolean {
  return loop.body.some((s) => {
    if (s.s === 'for') return touchesInEveryTrip(s, isElement);
    if (s.s === 'if' || s.s === 'switch') return false;
    let touches = false;
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        if (isElement(x)) touches = true;
      }),
    );
    return touches;
  });
}

export function copyPaysOff(
  loop: ForStmt,
  isElement: (e: Expr) => boolean,
  element: ShaderType,
  m: ModuleDecl,
): boolean {
  if (!touchesInEveryTrip(loop, isElement)) return false;
  const words = new Map<string, number>();
  touchIn(loop.body, isElement, '', { words, m });
  const touchedPerTrip = [...words.values()].reduce((a, b) => a + b, 0);
  const copied = 2 * (wordsOf(element, m) ?? Infinity);
  return touchedPerTrip * (loop.counted?.trips ?? ASSUMED_TRIPS) > copied;
}
