import type { Expr, FuncDecl, Stmt } from '../ir/index.js';
import { mapChildren, mapStmtExpr } from '../ir/visit.js';
import type { Marked } from './origins.js';
import type { Owner, Owners } from './owners.js';

const OPEN = '\u0001';
const CLOSE = '\u0002';
const END = '\u0003';
const LINE = '\u0004';

const STATEMENT_TAG = new RegExp(`^ *${LINE}(\\d+)\\(\\);$`);
const EXPRESSION_TAG = new RegExp(`${OPEN}(\\d+)${CLOSE}\\(|, ${END}\\)`, 'g');

const END_OF_TAG: Expr = { op: 'varref', name: END, type: { kind: 'void' } };

export interface Tagged {
  readonly fn: FuncDecl;
  readonly owners: readonly Owner[];
  readonly nodes: readonly Marked[];
}

export function tagged(f: FuncDecl, from: Owners, mayTag: (node: Marked) => boolean): Tagged {
  const owners: Owner[] = [];
  const nodes: Marked[] = [];
  const idOf = (owner: Owner): string => {
    if (!owners.includes(owner)) owners.push(owner);
    return String(owners.indexOf(owner));
  };
  const expr = (e: Expr, around: Owner): Expr => {
    const owner = from.ofExpression(e, around);
    if (owner === around || !mayTag(e)) return mapChildren(e, (c) => expr(c, around));
    nodes.push(e);
    const inside = mapChildren(e, (c) => expr(c, owner));
    const fn = `${OPEN}${idOf(owner)}${CLOSE}`;
    return { op: 'call', fn, args: [inside, END_OF_TAG], type: e.type };
  };
  const line = (owner: Owner): Stmt => ({
    s: 'call',
    expr: { op: 'call', fn: `${LINE}${idOf(owner)}`, args: [], type: { kind: 'void' } },
  });
  const stmt = (s: Stmt, owner: Owner): Stmt => {
    const e = (x: Expr): Expr => expr(x, owner);
    const inner = (b: readonly Stmt[]): Stmt[] => body(b, owner);
    if (s.s === 'for')
      return {
        ...s,
        init: mapStmtExpr(s.init, e),
        cond: e(s.cond),
        update: mapStmtExpr(s.update, e),
        body: inner(s.body),
      };
    if (s.s === 'if')
      return {
        ...s,
        arms: s.arms.map((a) => ({ ...a, cond: e(a.cond), body: inner(a.body) })),
        elseBody: s.elseBody && inner(s.elseBody),
      };
    if (s.s === 'switch')
      return {
        ...s,
        scrut: e(s.scrut),
        cases: s.cases.map((c) => ({ ...c, body: inner(c.body) })),
        defaultBody: s.defaultBody && inner(s.defaultBody),
      };
    return mapStmtExpr(s, e);
  };
  const body = (all: readonly Stmt[], around: Owner): Stmt[] => {
    const out: Stmt[] = [];
    let now = around;
    for (const s of all) {
      const owner = from.ofStatement(s);
      if (owner !== now && mayTag(s)) {
        nodes.push(s);
        out.push(line(owner));
        now = owner;
      }
      out.push(stmt(s, now));
    }
    const last = all.at(-1)?.s;
    if (now !== around && last !== 'return' && last !== 'discard') out.push(line(around));
    return out;
  };
  return { fn: { ...f, body: body(f.body, from.ofFunction(f)) }, owners, nodes };
}

export interface Read {
  readonly plain: string;
  readonly characters: ReadonlyMap<Owner, number>;
}

export function readTags(text: string, owners: readonly Owner[], whole: Owner): Read {
  const characters = new Map<Owner, number>();
  const blocks = [{ indent: -1, owner: whole }];
  const lines: string[] = [];
  const count = (owner: Owner, n: number): void => {
    characters.set(owner, (characters.get(owner) ?? 0) + n);
  };
  for (const line of text.split('\n')) {
    const indent = line.length - line.trimStart().length;
    const tag = STATEMENT_TAG.exec(line);
    while (line !== '' && blocks.at(-1)!.indent >= indent + (tag === null ? 1 : 0)) blocks.pop();
    if (tag !== null) {
      blocks.push({ indent, owner: owners[Number(tag[1])]! });
      continue;
    }
    const inside = [blocks.at(-1)!.owner];
    if (lines.length > 0) count(inside[0]!, 1);
    let plain = '';
    let from = 0;
    const piece = (to: number): void => {
      plain += line.slice(from, to);
      count(inside.at(-1)!, to - from);
    };
    for (const m of line.matchAll(EXPRESSION_TAG)) {
      piece(m.index);
      if (m[1] === undefined) inside.pop();
      else inside.push(owners[Number(m[1])]!);
      from = m.index + m[0].length;
    }
    piece(line.length);
    lines.push(plain);
  }
  return { plain: lines.join('\n'), characters };
}
