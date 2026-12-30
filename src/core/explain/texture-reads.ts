import type { Backend } from '../backend.js';
import { emitExpr, emitStmt, withDeclaredFns } from '../emit.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../ir/visit.js';
import { fnWrites, type FnWrites } from '../passes/effects.js';
import { intConsts, type IntConsts } from '../passes/opt/unroll.js';
import { exactly, notKnown, type Count, type Place } from './count.js';
import {
  isQuiet,
  NOTHING,
  ONE,
  ReadFlows,
  type Bounds,
  type ReadFlow as Flow,
} from './read-flow.js';
import type { MarkedProgram } from './origins.js';
import { turnsOf, type ForStmt } from './turns.js';

export const OF_STORAGE =
  'the reads of storage buffers, because WebGL2 holds a storage buffer in a texture';
export const OF_F64 =
  'the reads of a texture of one texel, which the compiler adds so that no driver changes the f64 arithmetic';

export const IN_HOST_TEXT = "the host's shader text supplies a function that this entry calls";

export interface TextureReads extends Bounds {
  readonly includes: readonly string[];
}

export interface ReadsProgram {
  readonly module: ModuleDecl;
  readonly functions: readonly FuncDecl[];
  readonly entry: FuncDecl;
}

const READS_A_TEXTURE = /^(?:texture(?:Sample|Load|Gather)|storageFetch|f64Guard$)/;

const PASS: Flow = { next: NOTHING };

const heldBy = <T>(node: T, map: (node: T, f: (e: Expr) => Expr) => T): readonly Expr[] => {
  const out: Expr[] = [];
  map(node, (e) => {
    out.push(e);
    return e;
  });
  return out;
};

class ReadsIn {
  private readonly flows: ReadFlows;
  private readonly functions: ReadonlyMap<string, FuncDecl>;
  private readonly known = new Map<string, Flow>();
  private readonly writes: FnWrites;
  private readonly consts: IntConsts;

  constructor(
    private readonly backend: Backend,
    private readonly module: ModuleDecl,
    private readonly program: MarkedProgram,
    private readonly turnsInSource: (loop: string) => Count | undefined,
    private readonly at: Place,
  ) {
    this.flows = new ReadFlows(at);
    this.functions = new Map(module.funcs.map((f) => [f.name, f]));
    this.writes = fnWrites(module);
    this.consts = intConsts(module);
  }

  isRead(e: Expr): boolean {
    return e.op === 'call' && !this.functions.has(e.fn) && READS_A_TEXTURE.test(e.fn);
  }

  ofFunction(f: FuncDecl): Flow {
    const known = this.known.get(f.name);
    if (known !== undefined) return known;
    const all = this.body(f.body);
    const flow = { next: this.flows.oneOf(all.next, all.return), discard: all.discard };
    this.known.set(f.name, flow);
    return flow;
  }

  ofEntry(f: FuncDecl): Bounds {
    const { next, discard } = this.ofFunction(f);
    return this.flows.oneOf(next, discard) ?? NOTHING;
  }

  private copiesInText<T>(
    node: T,
    map: (node: T, f: (e: Expr) => Expr) => T,
    write: (node: T) => string,
  ): { readonly text: string; readonly copies: readonly number[] } {
    const names: string[] = [];
    const named = map(node, (e) => {
      const name = `\u0001${String(names.length)}\u0002`;
      names.push(name);
      return { op: 'varref', type: e.type, name };
    });
    const text = withDeclaredFns(this.module, () => write(named));
    return { text, copies: names.map((name) => text.split(name).length - 1) };
  }

  private expr(e: Expr): Flow {
    const held = heldBy(e, mapChildren).map((c) => this.expr(c));
    const inside = held.every(isQuiet) ? PASS : this.children(e, held);
    if (e.op !== 'call') return inside;
    if (this.isRead(e)) return this.flows.then(inside, { next: ONE });
    if (e.host === true) return this.flows.then(inside, this.ofHostCall());
    const callee = this.functions.get(e.fn);
    return callee === undefined ? inside : this.flows.then(inside, this.ofFunction(callee));
  }

  private ofHostCall(): Flow {
    const any = { atLeast: 0, atMost: notKnown({ ...this.at, reason: IN_HOST_TEXT }) };
    return { next: any, discard: any };
  }

  private children(e: Expr, held: readonly Flow[]): Flow {
    if (e.op === 'logical') return this.flows.then(held[0]!, this.flows.either(PASS, held[1]!));
    const { text, copies } = this.copiesInText(e, mapChildren, (x) => emitExpr(x, this.backend));
    if (e.op === 'select' && text.includes(' ? ')) {
      const [cond, ifTrue, ifFalse] = held;
      const arm = this.flows.either(ifTrue!, ifFalse!);
      return this.flows.then(
        this.flows.copies(cond!, copies[0]!),
        this.flows.copies(arm, copies[1]!),
      );
    }
    return this.flows.inAnyOrder(held.map((f, i) => this.flows.copies(f, copies[i]!)));
  }

  private body(body: readonly Stmt[]): Flow {
    return body.reduce((all, s) => this.flows.then(all, this.stmt(s)), PASS);
  }

  private stmt(s: Stmt): Flow {
    switch (s.s) {
      case 'if':
        return s.arms.reduceRight(
          (rest, arm) =>
            this.flows.then(this.expr(arm.cond), this.flows.either(this.body(arm.body), rest)),
          this.body(s.elseBody ?? []),
        );
      case 'switch': {
        const bodies = [...s.cases.map((c) => c.body), s.defaultBody ?? []];
        const flow = bodies.map((b) => this.body(b)).reduce((a, b) => this.flows.either(a, b));
        const next = this.flows.oneOf(flow.next, flow.break);
        return this.flows.then(this.expr(s.scrut), { ...flow, next, break: undefined });
      }
      case 'for':
        return this.flows.then(
          this.stmt(s.init),
          this.flows.loop(this.expr(s.cond), this.body(s.body), this.stmt(s.update), this.turns(s)),
        );
      case 'break':
        return { break: NOTHING };
      case 'continue':
        return { continue: NOTHING };
      case 'discard':
        return { next: NOTHING, discard: NOTHING };
      case 'return':
        return this.flows.then(this.held(s), { return: NOTHING });
      default:
        return this.held(s);
    }
  }

  private held(s: Stmt): Flow {
    const held = heldBy(s, mapStmtExpr).map((e) => this.expr(e));
    if (held.every(isQuiet)) return PASS;
    const { copies } = this.copiesInText(s, mapStmtExpr, (x) => emitStmt(x, 0, this.backend));
    return this.flows.inAnyOrder(held.map((f, i) => this.flows.copies(f, copies[i]!)));
  }

  private turns(loop: ForStmt): Bounds {
    const emitted = turnsOf(loop, this.writes, this.consts);
    if (typeof emitted === 'number') return { atLeast: emitted, atMost: exactly(emitted) };
    const source = this.program.loopOf(loop);
    const inSource = source === undefined ? undefined : this.turnsInSource(source.key);
    return { atLeast: 0, atMost: inSource ?? notKnown({ ...this.at, reason: emitted.reason }) };
  }
}

export function textureReadsOf(
  backend: Backend,
  { module, functions, entry }: ReadsProgram,
  program: MarkedProgram,
  turnsInSource: (loop: string) => Count | undefined,
  at: Place,
): TextureReads {
  const reads = new ReadsIn(backend, module, program, turnsInSource, at);
  const called = new Set<string>();
  for (const f of functions)
    for (const s of f.body)
      eachStmtExpr(s, (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call' && reads.isRead(x)) called.add(x.fn);
        }),
      );
  const includes = [
    ...([...called].some((fn) => fn.startsWith('storageFetch')) ? [OF_STORAGE] : []),
    ...(called.has('f64Guard') ? [OF_F64] : []),
  ];
  return { ...reads.ofEntry(entry), includes };
}
