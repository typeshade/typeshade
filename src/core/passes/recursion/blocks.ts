import type { Expr, Stmt } from '../../ir/index.js';
import { boolT, u32T } from '../../ir/types.js';
import type { Frames } from './frames.js';

const lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });

export class Blocks {
  readonly bodies: Stmt[][] = [];
  readonly edges: number[][] = [];
  current = -1;
  closed = false;

  constructor(private readonly frames: Frames) {}

  open(): number {
    this.bodies.push([]);
    this.edges.push([]);
    return this.bodies.length - 1;
  }

  begin(id: number): void {
    this.current = id;
    this.closed = false;
  }

  emit(s: Stmt): void {
    if (this.closed) this.begin(this.open());
    this.bodies[this.current]!.push(s);
  }

  private setPc(to: number): Stmt {
    return { s: 'assign', target: this.frames.pcRef(), expr: lit(to) };
  }

  private link(to: number): void {
    this.edges[this.current]!.push(to);
  }

  private end(): void {
    this.bodies[this.current]!.push({ s: 'continue' });
    this.closed = true;
  }

  pop(): void {
    const sp = this.frames.spRef();
    this.emit({
      s: 'if',
      arms: [
        {
          cond: { op: 'compare', type: boolT, cop: '==', a: sp, b: lit(0) },
          body: [{ s: 'return' }],
        },
      ],
    });
    this.emit({
      s: 'assign',
      target: sp,
      expr: { op: 'binop', type: u32T, bop: '-', a: sp, b: lit(1) },
    });
    this.emit({
      s: 'assign',
      target: this.frames.pcRef(),
      expr: this.frames.top(this.frames.returnPoint),
    });
    this.end();
  }

  jump(to: number): void {
    if (this.closed) return;
    this.link(to);
    this.emit(this.setPc(to));
    this.end();
  }

  branch(cond: Expr, yes: number, no: number): void {
    this.link(yes);
    this.link(no);
    this.emit({
      s: 'if',
      arms: [{ cond, body: [this.setPc(yes)] }],
      elseBody: [this.setPc(no)],
    });
    this.end();
  }

  select(scrut: Expr, cases: readonly { values: number[]; to: number }[], other: number): void {
    for (const c of cases) this.link(c.to);
    this.link(other);
    this.emit({
      s: 'switch',
      scrut,
      cases: cases.map((c) => ({ values: c.values, body: [this.setPc(c.to)] })),
      defaultBody: [this.setPc(other)],
    });
    this.end();
  }

  call(entry: number, continuation: number): void {
    this.link(entry);
    this.link(continuation);
    this.emit(this.setPc(entry));
    this.end();
  }

  reachable(roots: readonly number[]): Set<number> {
    const seen = new Set<number>();
    const walk = (id: number): void => {
      if (seen.has(id)) return;
      seen.add(id);
      this.edges[id]!.forEach(walk);
    };
    roots.forEach(walk);
    return seen;
  }
}
