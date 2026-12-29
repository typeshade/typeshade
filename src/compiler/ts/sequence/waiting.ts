// Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { movedTempOf, runsFirst, runWithNext } from './moved.js';

type Statements = ReadonlyMap<string, readonly Stmt[]>;

export class Waiting {
  constructor(private left: Statements = new Map()) {}

  add(unit: readonly Stmt[]): ReadonlySet<string> {
    const names = new Set<string>();
    const left = new Map(this.left);
    for (const s of unit) {
      const name = movedTempOf(s);
      if (name === undefined) continue;
      names.add(name);
      left.set(name, [...(left.get(name) ?? []), s]);
    }
    if (names.size > 0) this.left = left;
    return names;
  }

  take(name: string): readonly Stmt[] {
    const statements = this.left.get(name);
    if (statements === undefined) return [];
    this.left = new Map([...this.left].filter(([other]) => other !== name));
    return statements;
  }

  takeUnread(names: ReadonlySet<string>, unit: readonly Stmt[]): readonly Stmt[] {
    if (names.size === 0) return [];
    const read = namesReadIn(unit);
    const left = new Map(this.left);
    let unread: readonly Stmt[] = [];
    let isFirst = true;
    const ahead: Stmt[] = [];
    for (const name of names) {
      const statements = [...unread, ...(left.get(name) ?? [])];
      left.delete(name);
      if (!read.has(name)) {
        unread = statements;
        continue;
      }
      if (isFirst) ahead.push(...unread);
      left.set(name, isFirst ? statements.slice(unread.length) : statements);
      [unread, isFirst] = [[], false];
    }
    this.left = left;
    return isFirst ? unread : ahead;
  }

  inEach(arms: readonly (() => void)[]): void {
    const before = this.left;
    const ends = arms.map((arm) => {
      this.left = before;
      arm();
      return this.left;
    });
    this.left = new Map([...before].filter(([name]) => ends.every((end) => end.has(name))));
  }
}

export function unitsOf(body: readonly Stmt[]): (readonly Stmt[])[] {
  const units: Stmt[][] = [];
  for (const [i, s] of body.entries()) {
    if (i > 0 && runWithNext(body[i - 1]!, s)) units.at(-1)!.push(s);
    else units.push([s]);
  }
  return units;
}

function namesReadIn(unit: readonly Stmt[]): ReadonlySet<string> {
  const read = new Set<string>();
  const visit = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e: Expr) =>
        eachExpr(e, (x) => {
          runsFirst(x).forEach((name) => read.add(name));
          if (x.op === 'varref') read.add(x.name);
        }),
      visit,
    );
  unit.forEach(visit);
  return read;
}
