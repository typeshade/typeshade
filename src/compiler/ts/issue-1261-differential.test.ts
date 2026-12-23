import { writeFileSync } from 'node:fs';
import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { parseSourceFile } from './program/source-file.js';
import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { checkDocumentsIn } from '../../language-service/check.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import {
  Skip,
  binary,
  bitsLit,
  bitsValue,
  convert,
  inRange,
  popcount,
  store,
  unify,
  wrap,
  type T,
  type V,
  unaryValue,
} from './issue-1261-differential/oracle.js';
import { rng } from './issue-1261-differential/rng.js';
import { FILE, INPUTS, LIBS, LIB_FILE } from './issue-1261-differential/libs.js';
import { FIXED } from './issue-1261-differential/fixed.js';
import { editedRanges } from './issue-1261-differential/ranges.js';

interface Expr {
  readonly text: string;
  readonly value: () => V;
}

const lit = (n: number, text = String(n)): Expr => ({ text, value: () => ({ t: 'k', v: n }) });

class Program {
  readonly lines: string[] = [];
  readonly pre: string[] = [];
  readonly env = new Map<string, V>();
  readonly steps: (() => void)[] = [];
  readonly names: string[] = [];
  readonly fns: {
    name: string;
    call: (args: Expr[]) => Expr;
    arity: number;
    args?: readonly T[];
    tree?: boolean;
  }[] = [];
  lib = 0;
  setm = false;
  constructor(readonly r: () => number) {}
  pick<X>(xs: readonly X[]): X {
    return xs[Math.floor(this.r() * xs.length)]!;
  }
  chance(p: number): boolean {
    return this.r() < p;
  }

  tree(): Expr {
    return this.pick([
      () => bitsLit(0xf0000000, '(0xF0000000|0)'),
      () => bitsLit(3000000000, '(3000000000|0)'),
      () => lit(-7 | 0, '(-7|0)'),
      () => lit(5 | 0, '(5|0)'),
      () => lit(1 | 2, '(1|2)'),
      () => lit(1 << 3, '(1<<3)'),
      () => lit(6 ^ 3, '(6^3)'),
      () => lit(~2, '(~2)'),
      () => lit(-(5 | 0), '(-(5|0))'),
      () => lit(~(1 | 2), '(~(1|2))'),
    ])();
  }

  quotient(): Expr {
    return this.pick([
      () => lit(2.5, '((5|0)/2)'),
      () => lit(8 / 3, '((1<<3)/3)'),
      () => lit(1.5, '((1|2)/2)'),
    ])();
  }

  treeish(): Expr {
    const fs = this.fns.filter((f) => f.tree === true);
    if (fs.length > 0 && this.chance(0.5)) return this.pick(fs).call([]);
    if (this.fns.some((f) => f.name === 'id') && this.chance(0.2)) {
      return this.fns.find((f) => f.name === 'id')!.call([this.tree()]);
    }
    return this.tree();
  }

  name(n: string): Expr {
    return {
      text: n,
      value: () => {
        const v = this.env.get(n);
        if (v === undefined) throw new Skip(`unbound ${n}`);
        return v;
      },
    };
  }

  leaf(t: T): Expr {
    if (t === 'i32') {
      return this.pick([() => this.name('ii'), () => this.conv('i32', this.leaf('k'))])();
    }
    if (t === 'u32') {
      return this.pick([() => this.name('vi'), () => this.conv('u32', this.leaf('k'))])();
    }
    if (t === 'f32') {
      return this.pick([() => this.name('f'), () => this.conv('f32', this.leaf('k'))])();
    }
    const known = this.names.filter((k) => this.declared(k) === 'k');
    return this.pick([
      () => lit(this.pick([2, 3, 4, 7, 9])),
      () => this.tree(),
      () => this.tree(),
      () => (known.length > 0 ? this.name(this.pick(known)) : lit(4)),
    ])();
  }

  readonly kinds = new Map<string, T>();
  declared(n: string): T | undefined {
    return this.kinds.get(n);
  }

  conv(to: 'i32' | 'u32' | 'f32', a: Expr): Expr {
    return { text: `${to}(${a.text})`, value: () => ({ t: to, v: convert(to, a.value()) }) };
  }

  bin(op: string, a: Expr, b: Expr): Expr {
    return { text: `(${a.text} ${op} ${b.text})`, value: () => binary(op, a.value(), b.value()) };
  }

  unary(op: '-' | '~', a: Expr): Expr {
    return {
      text: `(${op}${a.text})`,
      value: () => {
        const x = a.value();
        if (x.t === 'bool') throw new Skip('bool');
        return unaryValue(op, x);
      },
    };
  }

  call(fn: string, args: Expr[]): Expr {
    return {
      text: `${fn}(${args.map((a) => a.text).join(', ')})`,
      value: () => {
        const vs = args.map((a) => a.value());
        if (fn === 'select') {
          if (vs[2]!.t !== 'bool') throw new Skip('select');
          const t = unify(vs[0]!, vs[1]!);
          return { t, v: vs[2]!.v ? vs[1]!.v : vs[0]!.v };
        }
        const t = vs.slice(1).reduce((acc, v) => unify({ t: acc, v: 0 }, v), vs[0]!.t);
        const xs = vs.map((v) => v.ts ?? v.v);
        if (t === 'bool') throw new Skip('bool');
        switch (fn) {
          case 'abs':
            return { t, v: wrap(t, Math.abs(xs[0]!)) };
          case 'sign':
            if (t === 'u32') throw new Skip('sign u32');
            return { t, v: Math.sign(xs[0]!) };
          case 'countOneBits':
            if (t === 'f32' || !Number.isInteger(xs[0]!)) throw new Skip('bits');
            return { t, v: popcount(xs[0]!) };
          case 'min':
            return { t, v: wrap(t, Math.min(xs[0]!, xs[1]!)) };
          case 'max':
            return { t, v: wrap(t, Math.max(xs[0]!, xs[1]!)) };
          default:
            if (xs[1]! > xs[2]!) throw new Skip('clamp bounds');
            return { t, v: wrap(t, Math.min(Math.max(xs[0]!, xs[1]!), xs[2]!)) };
        }
      },
    };
  }

  cond(c: Expr, a: Expr, b: Expr): Expr {
    return {
      text: `(${c.text} ? ${a.text} : ${b.text})`,
      value: () => {
        const cv = c.value();
        if (cv.t !== 'bool') throw new Skip('cond');
        const [x, y] = [a.value(), b.value()];
        const t = unify(x, y);
        return { ...(cv.v ? x : y), t };
      },
    };
  }

  vector(t: 'u32' | 'i32'): Expr {
    const [a, b] = [this.expr(t, 1), this.expr('k', 1)];
    const which = this.pick(['x', 'y', 'yx.x']);
    const ctor = t === 'u32' ? 'vec2u' : 'vec2i';
    return {
      text: `${ctor}(${a.text}, ${b.text}).${which}`,
      value: () => {
        const parts = [a.value(), b.value()].map((v) => {
          if (v.t !== 'k' && v.t !== t) throw new Skip('vector element');
          if (!Number.isInteger(v.v) || !inRange(t, v.v)) throw new Skip('vector element value');
          return v.v;
        });
        return { t, v: which === 'x' ? parts[0]! : parts[1]! };
      },
    };
  }

  vectorF(): Expr {
    const [a, b] = [this.expr(this.pick<T>(['f32', 'k']), 1), this.expr('k', 1)];
    const which = this.pick(['x', 'y'] as const);
    return {
      text: `vec2(${a.text}, ${b.text}).${which}`,
      value: () => {
        const parts = [a.value(), b.value()].map((v) => {
          if (v.t !== 'k' && v.t !== 'f32') throw new Skip('vector element');
          return Math.fround(v.v);
        });
        return { t: 'f32', v: which === 'x' ? parts[0]! : parts[1]! };
      },
    };
  }

  expr(t: T, depth: number): Expr {
    if (depth <= 0 || this.chance(0.22)) return this.leaf(t);
    const peer = (): T => (t === 'k' || this.chance(0.4) ? 'k' : t);
    const kind = this.r();
    if (kind < 0.45) {
      const ops =
        t === 'f32'
          ? ['/', '%', '+', '-', '*']
          : ['/', '/', '%', '+', '-', '*', '&', '|', '^', '<<', '>>', '>>', '>>>'];
      const op = this.pick(ops);
      const side = this.chance(0.5);
      const a = this.expr(side ? t : peer(), depth - 1);
      const shift = op === '<<' || op === '>>' || op === '>>>';
      const b = shift
        ? this.pick([() => lit(this.pick([1, 2, 4])), () => this.name('vi'), () => this.tree()])()
        : this.expr(side ? peer() : t, depth - 1);
      return this.bin(op, a, b);
    }
    if (kind < 0.55 && t !== 'f32')
      return this.unary(this.pick(['-', '~'] as const), this.expr(t, depth - 1));
    if (kind < 0.67) {
      const fn = this.pick(['abs', 'min', 'max', 'clamp', 'countOneBits', 'sign', 'select']);
      if (fn === 'select') {
        return this.call('select', [
          this.expr(peer(), depth - 1),
          this.chance(0.5) ? this.tree() : this.expr(t, depth - 1),
          this.compare(depth - 1),
        ]);
      }
      if (fn === 'clamp') {
        return this.call('clamp', [this.expr(t, depth - 1), lit(0), lit(this.pick([5, 9, 100]))]);
      }
      if (fn === 'min' || fn === 'max') {
        return this.call(fn, [this.expr(t, depth - 1), this.expr(peer(), depth - 1)]);
      }
      return this.call(fn, [this.expr(t, depth - 1)]);
    }
    if (kind < 0.77) {
      return this.cond(
        this.compare(depth - 1),
        this.chance(0.5) ? this.tree() : this.expr(t, depth - 1),
        this.expr(peer(), depth - 1),
      );
    }
    if (kind < 0.83 && (t === 'u32' || t === 'i32')) return this.vector(t);
    if (kind < 0.83 && t === 'f32') return this.vectorF();
    if (kind < 0.9 && this.fns.length > 0) {
      const f = this.pick(this.fns);
      return f.call(
        Array.from({ length: f.arity }, (_, i) =>
          this.expr(f.args?.[i] ?? this.pick<T>(['k', 'i32']), depth - 1),
        ),
      );
    }
    if (kind < 0.96 && t !== 'k' && t !== 'bool') {
      return this.bin(this.pick(['+', '-']), this.conv(t, lit(2)), lit(1));
    }
    return this.leaf(t);
  }

  compare(depth: number): Expr {
    const t = this.pick<T>(['k', 'i32', 'u32']);
    return this.bin(
      this.pick(['<', '<=', '>', '>=', '==', '!=']),
      this.expr(t, depth),
      this.expr('k', depth),
    );
  }

  prelude(): void {
    if (this.chance(0.4)) {
      const e = this.tree();
      this.pre.push(`const K = ${e.text};`);
      this.bind('K', 'k', () => e.value());
      if (this.chance(0.4)) {
        const d = this.bin(this.pick(['+', '*', '|']), this.name('K'), lit(this.pick([1, 3, 7])));
        this.pre.push(`const K2 = ${d.text};`);
        this.bind('K2', 'k', () => d.value());
      }
    }
    if (this.chance(0.2)) {
      const [a, op, b] = this.pick([
        [1, '|', 2],
        [6, '^', 3],
        [12, '&', 5],
      ] as const);
      const v = op === '|' ? a | b : op === '^' ? a ^ b : a & b;
      this.pre.push(`const KB = ${String(a)} ${op} ${String(b)};`);
      this.bind('KB', 'k', () => ({ t: 'k', v }));
    }
    if (this.chance(0.2)) {
      const e = this.tree();
      this.pre.push(`let M = ${e.text};`);
      this.bind('M', 'k', () => e.value());
    }
    if (this.chance(0.3)) {
      this.lib = this.chance(0.6) ? 0 : 1 + Math.floor(this.r() * (LIBS.length - 1));
      const extra = this.lib === 1 ? ', LQ' : this.lib === 2 ? ', lh' : '';
      this.pre.unshift(`import { L, LB, LK, lg${extra} } from "./lib.shade";`);
      this.bind('L', 'k', () => ({ t: 'k', v: 3 }));
      this.bind('LB', 'k', () => bitsValue(0xf0000000));
      this.bind('LK', 'k', () => ({ t: 'k', v: 3 }));
      if (this.lib === 1) this.bind('LQ', 'f32', () => ({ t: 'f32', v: 1.5 }));
      this.fns.push({
        name: 'lg',
        arity: 0,
        tree: true,
        call: () => ({ text: 'lg()', value: () => ({ t: 'k', v: 6 ^ 3 }) }),
      });
      if (this.lib === 2) {
        this.fns.push({
          name: 'lh',
          arity: 0,
          call: () => ({ text: 'lh()', value: () => ({ t: 'f32', v: 2.5 }) }),
        });
      }
    }
    if (this.chance(0.2)) {
      this.pre.push(
        `function id<T>(a: T): T {\n  ${this.pick([
          'return a;',
          'let b = a;\n  return b;',
          'const b = a;\n  return b;',
        ])}\n}`,
      );
      this.fns.push({
        name: 'id',
        arity: 1,
        args: [this.pick<T>(['k', 'i32', 'u32'])],
        call: (args) => ({ text: `id(${args[0]!.text})`, value: () => args[0]!.value() }),
      });
    }
    if (this.chance(0.2)) {
      const e = this.tree();
      this.pre.push(
        `function gm(c: bool) {\n  if (c) {\n    return ${e.text};\n  }\n  return 5;\n}`,
      );
      this.fns.push({
        name: 'gm',
        arity: 0,
        tree: true,
        call: () => ({ text: 'gm(vi > 3)', value: e.value }),
      });
    }
    if (this.chance(0.2)) {
      const e = this.tree();
      this.pre.push(`const ga = () => ${e.text};`);
      this.fns.push({
        name: 'ga',
        arity: 0,
        tree: true,
        call: () => ({ text: 'ga()', value: e.value }),
      });
    }
    if (this.chance(0.15)) {
      const e = this.tree();
      this.pre.push(`class C {\n  static g() {\n    return ${e.text};\n  }\n}`);
      this.fns.push({
        name: 'C.g',
        arity: 0,
        tree: true,
        call: () => ({ text: 'C.g()', value: e.value }),
      });
    }
    if (this.chance(0.1)) {
      const e = this.tree();
      this.pre.push(`class G {\n  x: i32 = 0;\n  get v() {\n    return ${e.text};\n  }\n}`);
      this.fns.push({
        name: 'G.v',
        arity: 0,
        tree: true,
        call: () => ({ text: 'new G().v', value: e.value }),
      });
    }
    if (this.chance(0.15)) {
      const e = this.pick([() => this.tree(), () => bitsLit(3000000000, '(3000000000|0)')])();
      this.pre.push(`let MS = 4;\nfunction setm() {\n  MS = ${e.text};\n}`);
      this.setm = true;
      this.bind('MS', 'k', () => e.value());
    }
    if (this.chance(0.2)) {
      this.pre.push('function hu(a: u32): u32 {\n  return a + 1;\n}');
      this.fns.push({
        name: 'hu',
        arity: 1,
        args: [this.pick<T>(['k', 'u32'])],
        call: (args) => ({
          text: `hu(${args[0]!.text})`,
          value: () => {
            const a = args[0]!.value();
            if (a.t !== 'k' && a.t !== 'u32') throw new Skip('argument type');
            return { t: 'u32', v: (store('u32', a) + 1) >>> 0 };
          },
        }),
      });
    }
    if (this.chance(0.2)) {
      const e = this.tree();
      this.pre.push(`function gg2() {\n  let x = ${e.text};\n  return x;\n}`);
      this.fns.push({
        name: 'gg2',
        arity: 0,
        tree: true,
        call: () => ({ text: 'gg2()', value: e.value }),
      });
    }
    if (this.chance(0.2)) {
      const e = this.tree();
      this.pre.push(`function gg3() {\n  return abs(${e.text});\n}`);
      const a = this.call('abs', [e]);
      this.fns.push({
        name: 'gg3',
        arity: 0,
        tree: true,
        call: () => ({ text: 'gg3()', value: a.value }),
      });
    }
    if (this.chance(0.3)) {
      this.pre.push('function hh(a: i32): i32 {\n  return a + 1;\n}');
      this.fns.push({
        name: 'hh',
        arity: 1,
        call: (args) => ({
          text: `hh(${args[0]!.text})`,
          value: () => {
            const a = args[0]!.value();
            if (a.t !== 'k' && a.t !== 'i32') throw new Skip('argument type');
            return { t: 'i32', v: (store('i32', a) + 1) | 0 };
          },
        }),
      });
    }
    if (this.chance(0.3)) {
      const e = this.tree();
      const exported = this.chance(0.4);
      this.pre.push(`${exported ? 'export ' : ''}function gg() {\n  return ${e.text};\n}`);
      this.fns.push({
        name: 'gg',
        arity: 0,
        tree: true,
        call: () => ({
          text: 'gg()',
          value: () => e.value(),
        }),
      });
    }
  }

  bind(n: string, kind: T, value: () => V): void {
    this.names.push(n);
    this.kinds.set(n, kind);
    this.steps.push(() => this.env.set(n, value()));
  }

  assign(t: T, before: V, op: string | undefined, rhs: V): V {
    const next = op === undefined ? rhs : binary(op, before, rhs);
    if (t === 'k') return next;
    if (next.t !== 'k' && next.t !== t) throw new Skip('assignment type');
    if (op !== undefined && !Number.isInteger(next.v) && t !== 'f32') return { t: 'k', v: next.v };
    return { t, v: t === 'f32' ? Math.fround(next.v) : store(t as 'i32' | 'u32', next) };
  }

  build(): { source: string; value: number | undefined; lib: number } {
    for (const [k, v] of Object.entries(INPUTS)) {
      this.env.set(k, { t: k === 'ii' ? 'i32' : k === 'vi' ? 'u32' : 'f32', v });
    }
    this.prelude();
    if (this.chance(0.4)) {
      const e = this.pick([() => lit(this.pick([4, 7])), () => this.tree()])();
      this.lines.push(`const k = ${e.text};`);
      this.bind('k', 'k', () => e.value());
      if (this.chance(0.3)) {
        const d = this.bin(this.pick(['+', '*', '|']), this.name('k'), lit(this.pick([1, 7])));
        this.lines.push(`const k2 = ${d.text};`);
        this.bind('k2', 'k', () => d.value());
      }
    }
    const result = this.pick<T>(['f32', 'i32', 'u32']);
    if (this.setm) this.lines.push('setm();');
    if (this.names.includes('M') && this.chance(0.4)) {
      const rhs = this.pick([
        () => this.tree(),
        () => bitsLit(3000000000, '(3000000000|0)'),
        () => this.bin('|', this.name('M'), lit(0)),
        () => this.expr('k', 1),
      ])();
      this.lines.push(`M = ${rhs.text};`);
      this.steps.push(() =>
        this.env.set('M', this.assign('k', this.env.get('M')!, undefined, rhs.value())),
      );
    }
    const form = this.r();
    let ret: Expr;
    if (form < 0.45) {
      const annotated = this.chance(0.25) ? this.pick<T>(['i32', 'u32', 'f32']) : undefined;
      const ty = annotated ?? this.pick<T>(['k', 'k', 'k', 'k', 'i32', 'u32', 'f32']);
      const init = this.chance(0.4)
        ? this.pick([
            () => this.treeish(),
            () => this.call('abs', [this.treeish()]),
            () => this.call('min', [this.treeish(), lit(9)]),
            () => this.call('sign', [this.treeish()]),
            () => this.call('select', [lit(3), this.treeish(), this.compare(0)]),
            () => this.cond(this.compare(0), this.treeish(), lit(3)),
          ])()
        : this.expr(annotated ?? ty, 2);
      this.lines.push(`let a${annotated !== undefined ? `: ${annotated}` : ''} = ${init.text};`);
      const target: T = annotated ?? 'k';
      this.bind('a', target, () => this.assign(target, { t: 'k', v: 0 }, undefined, init.value()));
      if (this.chance(0.4)) {
        this.lines.push('let b = a;');
        this.bind('b', 'k', () => this.env.get('a')!);
      }
      if (this.chance(0.35)) {
        const rhs = this.pick([
          () => this.treeish(),
          () => bitsLit(3000000000, '(3000000000|0)'),
          () => this.expr(this.pick<T>(['k', result]), 1),
          () => this.bin(this.pick(['+', '|']), this.name('a'), this.tree()),
          () => this.call('select', [lit(1), this.tree(), this.compare(0)]),
        ])();
        const where = this.pick(['plain', 'for', 'if'] as const);
        const stmt = `a = ${rhs.text};`;
        this.lines.push(
          where === 'plain'
            ? stmt
            : where === 'for'
              ? `for (let i = 0; i < 2; i++) {\n    ${stmt}\n  }`
              : `if (vi > 3) {\n    ${stmt}\n  }`,
        );
        this.steps.push(() => {
          for (let i = 0; i < (where === 'for' ? 2 : 1); i++) {
            this.env.set('a', this.assign(target, this.env.get('a')!, undefined, rhs.value()));
          }
        });
      }
      if (this.chance(0.7)) {
        const op = this.pick(['/', '/', '%', '>>', '+', '*', '-']);
        const rhs = this.pick([
          () => lit(this.pick([2, 3, 4])),
          () => this.quotient(),
          () => this.tree(),
          () =>
            this.name(this.pick(['vi', 'ii', ...this.names.filter((n) => n !== 'a' && n !== 'b')])),
          () => this.conv(this.pick(['i32', 'u32', 'f32'] as const), lit(2)),
          () => this.bin('+', this.conv(this.pick(['i32', 'u32', 'f32'] as const), lit(2)), lit(1)),
        ])();
        const compound = this.chance(0.5);
        this.lines.push(compound ? `a ${op}= ${rhs.text};` : `a = a ${op} ${rhs.text};`);
        this.steps.push(() => {
          const before = this.env.get('a')!;
          const t = before.t === 'k' || target === 'k' ? (target === 'k' ? 'k' : target) : before.t;
          this.env.set('a', this.assign(t, before, op, rhs.value()));
        });
      }
      const use = this.chance(0.5)
        ? this.name(this.chance(0.5) && this.names.includes('b') ? 'b' : 'a')
        : this.expr(result, 1);
      ret = this.chance(0.5)
        ? this.bin(this.pick(['/', '+', '*', '%', '-']), this.name('a'), use)
        : use;
    } else if (form < 0.55) {
      const e = this.expr(this.pick<T>(['k', result]), 2);
      const op = this.pick(['+', '*', '-', '/']);
      this.lines.push(`let s = ${this.pick(['0', '1', 'vi', 'ii'])};`);
      const start = this.lines.at(-1)!.split('= ')[1]!.replace(';', '');
      this.lines.push(`for (let i = 0; i < 3; i++) {\n    s ${op}= ${e.text};\n  }`);
      this.steps.push(() => {
        let s: V =
          start === 'vi' || start === 'ii' ? this.env.get(start)! : { t: 'k', v: Number(start) };
        for (let i = 0; i < 3; i++) s = this.assign(s.t === 'k' ? 'k' : s.t, s, op, e.value());
        this.env.set('s', s);
      });
      ret = this.name('s');
    } else if (form < 0.65) {
      this.pre.push(`class P {\n  x: ${result === 'f32' ? 'f32' : result} = 0;\n}`);
      const e = this.chance(0.3) ? this.quotient() : this.expr(this.pick<T>(['k', result]), 2);
      const op = this.chance(0.5) ? undefined : this.pick(['+', '*', '/']);
      this.lines.push('let p = new P();');
      this.lines.push(op === undefined ? `p.x = ${e.text};` : `p.x ${op}= ${e.text};`);
      this.steps.push(() =>
        this.env.set('p.x', this.assign(result, { t: result, v: 0 }, op, e.value())),
      );
      ret = { text: 'p.x', value: () => this.env.get('p.x')! };
    } else if (form < 0.73) {
      const el: T = result === 'u32' ? 'u32' : 'i32';
      const e = this.chance(0.3) ? this.quotient() : this.expr(this.pick<T>(['k', el]), 2);
      const op = this.chance(0.5) ? undefined : this.pick(['+', '*']);
      this.lines.push(`let xs: array<${el}, 2> = [1, 2];`);
      this.lines.push(op === undefined ? `xs[1] = ${e.text};` : `xs[1] ${op}= ${e.text};`);
      this.steps.push(() => this.env.set('xs1', this.assign(el, { t: el, v: 2 }, op, e.value())));
      ret = { text: 'xs[1]', value: () => this.env.get('xs1')! };
    } else if (form < 0.79) {
      const el: T = result === 'u32' ? 'u32' : 'i32';
      const lane = this.pick(['x', 'y'] as const);
      const e = this.chance(0.3) ? this.quotient() : this.expr(this.pick<T>(['k', el]), 2);
      const op = this.pick(['+', '*', '-']);
      this.lines.push(`let v = ${el === 'u32' ? 'vec2u' : 'vec2i'}(1, 2);`);
      this.lines.push(`v.${lane} ${op}= ${e.text};`);
      this.steps.push(() =>
        this.env.set('vl', this.assign(el, { t: el, v: lane === 'x' ? 1 : 2 }, op, e.value())),
      );
      ret = { text: `v.${lane}`, value: () => this.env.get('vl')! };
    } else if (form < 0.87) {
      const init = (): Expr =>
        this.pick([
          () => this.tree(),
          () => this.tree(),
          () => lit(this.pick([2, 3, 4, 7, 268435456])),
          () => this.bin(this.pick(['|', '^']), this.bin('+', lit(2147483647), lit(1)), lit(0)),
          () => this.bin('<<', lit(1), lit(this.pick([30, 31]))),
          () => this.expr('k', 1),
        ])();
      const ea = init();
      const via = this.chance(0.35) ? this.pick(['untyped', 'typed'] as const) : undefined;
      if (via === undefined) {
        this.lines.push(`let a = ${ea.text};`);
        this.bind('a', 'k', () => ea.value());
      } else {
        this.pre.push('class Q {\n  v: i32 = 0;\n}', 'class S2 {\n  v = 0;\n  w = 0;\n}');
        if (this.chance(0.3)) {
          this.pre.push(`class C3 {\n  get v() {\n    return ${this.tree().text};\n  }\n}`);
        }
        const cls = via === 'typed' ? 'Q' : 'S2';
        this.lines.push(`let s${this.chance(0.5) ? `: ${cls}` : ''} = new ${cls}();`);
        this.lines.push(`s.v = ${ea.text};`);
        const read = this.pick(['access', 'pattern', 'parameter'] as const);
        if (read === 'parameter') {
          this.pre.push(`function hv(s: ${cls}) {\n  return s.v;\n}`);
          this.lines.push('let a = hv(s);');
        } else {
          this.lines.push(read === 'pattern' ? 'let { v: a } = s;' : 'let a = s.v;');
        }
        this.bind('a', via === 'typed' ? 'i32' : 'k', () =>
          via === 'typed'
            ? this.assign('i32', { t: 'i32', v: 0 }, undefined, ea.value())
            : ea.value(),
        );
      }
      const ec = this.chance(0.3)
        ? this.bin(this.pick(['+', '|', '*']), this.name('a'), lit(this.pick([0, 1, 3])))
        : init();
      this.lines.push(`let c = ${ec.text};`);
      this.bind('c', 'k', () => ec.value());
      if (this.chance(0.2)) {
        const n = this.chance(0.25) ? this.name('vi') : lit(this.pick([1, 5, 9]));
        this.lines.push(`c = ${n.text};`);
        this.steps.push(() => this.env.set('c', n.value()));
      }
      const accumulated = this.chance(0.25);
      if (accumulated) {
        const trips = this.pick([2, 3, 4, 30]);
        const step = this.pick([() => this.tree(), () => this.name('a'), () => lit(1073741824)])();
        this.lines.push(
          `for (let i = 0; i < ${String(trips)}; i++) {\n    c += ${step.text};\n  }`,
        );
        this.steps.push(() => {
          for (let i = 0; i < trips; i++)
            this.env.set('c', binary('+', this.env.get('c')!, step.value()));
        });
      }
      if (this.chance(0.3)) {
        const op = this.pick(['+', '-', '|', '^']);
        const n = lit(this.pick([0x10000000, 0x40000000, 3]));
        const stmt = this.chance(0.5) ? `a ${op}= ${n.text};` : `a = a ${op} ${n.text};`;
        const where = this.pick(['plain', 'if', 'for'] as const);
        this.lines.push(
          where === 'plain'
            ? stmt
            : where === 'if'
              ? `if (vi > 3) {\n    ${stmt}\n  }`
              : `for (let i = 0; i < 2; i++) {\n    ${stmt}\n  }`,
        );
        this.steps.push(() => {
          for (let i = 0; i < (where === 'for' ? 2 : 1); i++) {
            this.env.set('a', this.assign('k', this.env.get('a')!, op, n.value()));
          }
        });
      }
      const [l, r] = this.pick([
        ['a', 'a'],
        ['a', 'a'],
        ['a', 'c'],
        ['c', 'a'],
        ['c', 'c'],
      ] as const);
      const op = this.pick(['+', '-', '*', '&', '|', '^', '<<', '<<']);
      let amount = this.name(r);
      if (op === '<<' && this.chance(0.5)) {
        const n = this.pick([31, -1, 2, 30]);
        this.lines.push(`let sa: i32 = ${String(n)};`);
        this.bind('sa', 'i32', () => ({ t: 'i32', v: n }));
        amount = this.name(this.pick(['sa', 'sa', 'ii', 'vi']));
      }
      let e = accumulated && this.chance(0.5) ? this.name('c') : this.bin(op, this.name(l), amount);
      if (this.chance(0.3))
        e = this.bin(this.pick(['+', '-']), e, this.name(this.pick(['a', 'c'])));
      if (this.chance(0.5)) {
        const beside = this.pick(['+', '-', '*', '&', '|', '^']);
        const big = () => bitsLit(0xf0000000, '(0xF0000000|0)');
        const left = this.pick([big, big, () => this.name('a'), () => e])();
        e = this.chance(0.5)
          ? this.bin(beside, left, this.name('vi'))
          : this.bin(beside, this.name('vi'), left);
        if (this.chance(0.2)) e = this.unary('~', e);
      }
      if (this.chance(0.25)) {
        this.lines.push(`let d = ${e.text};`);
        const held = e;
        this.bind('d', 'k', () => held.value());
        e = this.name('d');
      }
      ret = this.pick([
        () => e,
        () =>
          this.bin(
            this.pick(['/', '%']),
            e,
            this.pick([() => this.name('vi'), () => lit(this.pick([3, 7]))])(),
          ),
        () => this.call('max', [e, this.name('vi')]),
        () => this.cond(this.bin(this.pick(['>', '<', '==']), e, this.name('vi')), lit(1), lit(0)),
      ])();
    } else {
      ret = this.expr(this.pick<T>(['k', 'k', result]), 3);
    }
    const wrapped = this.chance(0.45);
    this.lines.push(`return ${wrapped ? `${result}(${ret.text})` : ret.text};`);
    const source =
      '"use typeshade";\n' +
      (this.pre.length > 0 ? `${this.pre.join('\n')}\n` : '') +
      `export function t(ii: i32, vi: u32, f: f32): ${result} {\n  ${this.lines.join('\n  ')}\n}\n`;
    let expected: number | undefined;
    try {
      for (const s of this.steps) s();
      const v = ret.value();
      if (v.t === 'bool') throw new Skip('bool result');
      if (!wrapped && v.t !== 'k' && v.t !== result) throw new Skip('result type');
      expected =
        result === 'f32'
          ? Math.fround(v.v)
          : wrapped
            ? convert(result as 'i32' | 'u32', v)
            : store(result as 'i32' | 'u32', v);
    } catch (e) {
      if (!(e instanceof Skip)) throw e;
      expected = undefined;
    }
    return { source, value: expected, lib: this.lib };
  }
}

interface Line {
  readonly file: string;
  readonly code: string;
  readonly message: string;
  readonly line: number;
  readonly start: number;
  readonly length: number;
}

const fileOf = (name: string | undefined): string =>
  name !== undefined && name.includes('lib.shade') ? LIB_FILE : FILE;

interface Program2 {
  readonly main: string;
  readonly lib: string;
}

const readerOf =
  (p: Program2) =>
  (uri: string): string | undefined =>
    uri.includes('lib.shade') ? p.lib : undefined;

function compiled(p: Program2): Line[] {
  const read = readerOf(p);
  const of = (text: string, fileName: string, keep: (d: string) => boolean): Line[] =>
    compile(text, { fileName, readDocument: read })
      .diagnostics.filter((d) => d.category === 'error' && keep(fileOf(d.fileName)))
      .map((d) => ({
        file: fileOf(d.fileName),
        code: d.code ?? '',
        message: d.message,
        line: d.line,
        start: d.start,
        length: d.length,
      }));
  const imports = p.main.includes('./lib.shade');
  return [
    ...of(p.main, FILE, (f) => f === FILE),
    ...(imports ? of(p.lib, LIB_FILE, (f) => f === LIB_FILE) : []),
  ];
}

let current: Program2 = { main: '', lib: '' };
const sharedService = createTypeshadeLanguageService({
  readDocument: (uri) => (uri.includes('lib.shade') ? current.lib : undefined),
});

function editor(p: Program2): Line[] {
  current = p;
  return checkDocumentsIn(sharedService, [{ path: FILE, uri: FILE, text: p.main }], {
    readDocument: readerOf(p),
  })
    .diagnostics.filter((d) => d.severity === 'error' && d.source === 'typeshade')
    .map((d) => ({
      file: fileOf(d.file),
      code: d.code,
      message: d.message,
      line: d.line,
      start: d.offset,
      length: d.length,
    }));
}

const key = (d: Line): string => `${d.file}|${String(d.line)}|${d.code}: ${d.message}`;

interface Change {
  readonly file: string;
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

function declarationAt(
  text: string,
  name: string,
  at: number,
  type: string,
): { start: number; end: number; text: string } | undefined {
  const re = new RegExp(`\\b(?:let|const) ${name}(\\s*)(?::\\s*\\w+\\s*)?=`, 'g');
  let best: RegExpExecArray | undefined;
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    if (m.index < at || best === undefined) best = m;
    if (m.index >= at) break;
  }
  if (best === undefined) return undefined;
  const start = best.index + best[0].indexOf(name) + name.length;
  const end = best.index + best[0].length - 1;
  return { start, end, text: `: ${type} ` };
}

function initializerEnd(text: string, from: number): number {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ';' && depth === 0) return i;
  }
  return text.length;
}

function conversionAt(
  text: string,
  name: string,
  at: number,
  type: string | undefined,
  value: string,
): { start: number; end: number; text: string } | undefined {
  const found = declarationAt(text, name, at, type ?? '');
  if (found === undefined) return undefined;
  return {
    start: found.start,
    end: initializerEnd(text, found.end + 1),
    text: `${type === undefined ? '' : `: ${type}`} = ${value}`,
  };
}

const bare = (e: string): string => e.replace(/[\s()]/g, '');

function storeAt(
  text: string,
  name: string,
  value: string,
): { start: number; end: number; text: string } | undefined {
  const re = new RegExp(`(?<!(?:let|const) )\\b${name} = `, 'g');
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    const start = m.index + m[0].length;
    const end = initializerEnd(text, start);
    if (bare(text.slice(start, end)) === bare(value.slice(4, -1))) {
      return { start, end, text: value };
    }
  }
  return undefined;
}

function editOf(text: string, d: Line): Change | undefined | 'unreadable' {
  const value =
    / Write the (?:u32|i32) with the same bits, (0x[0-9a-f]+|-?\d+)(?:, or declare a u32)?\.$/.exec(
      d.message,
    );
  if (value !== null) {
    return { file: d.file, start: d.start, end: d.start + d.length, text: value[1]! };
  }
  const m =
    /[Ww]rite "([^"]*(?:"[^"]*"[^"]*)*?)" for the (?:float division|integer division|u32 value|i32 value|u32 shift)\.$/.exec(
      d.message,
    ) ?? /[Ww]rite "([^"]*)"\.$/.exec(d.message);
  if (m === null) return undefined;
  const edit = m[1]!;
  const converted = /^(?:let|const) (\w+)(?:: (\w+))? = ((?:u32|i32)\(.*\))$/.exec(edit);
  if (converted !== null) {
    const at = conversionAt(text, converted[1]!, d.start, converted[2], converted[3]!);
    return at === undefined ? 'unreadable' : { file: d.file, ...at };
  }
  const stored = /^(\w+) = ((?:u32|i32)\(.*\))$/.exec(edit);
  if (stored !== null) {
    const at = storeAt(text, stored[1]!, stored[2]!);
    return at === undefined ? 'unreadable' : { file: d.file, ...at };
  }
  const decl = /^(let|const) (\w+): (\w+) = /.exec(edit);
  if (decl !== null) {
    const at = declarationAt(text, decl[2]!, d.start, decl[3]!);
    return at === undefined ? 'unreadable' : { file: d.file, ...at };
  }
  return { file: d.file, start: d.start, end: d.start + d.length, text: edit };
}

function genericEdits(text: string, d: Line): Change[][] | undefined {
  const wrap =
    /Write ((?:[\w(]+\(…\)+(?:, | or )?)+) around ((?:each of )?"[^"]*"(?:(?:, | and )"[^"]*")*) to choose (?:the division|its value)\.$/.exec(
      d.message,
    );
  if (wrap !== null) {
    const forms = wrap[1]!.split(/, | or /).map((f) => f.replace(/…/, '%'));
    const subjects = [...wrap[2]!.matchAll(/"([^"]*)"/g)].map((x) => x[1]!);
    const span = text.slice(d.start, d.start + d.length);
    const word = (c: string | undefined) => c !== undefined && /\w/.test(c);
    const occurrences = (subject: string): number[] => {
      const at: number[] = [];
      for (let k = span.indexOf(subject); k >= 0; k = span.indexOf(subject, k + subject.length)) {
        const bounded =
          !(word(subject[0]) && word(span[k - 1])) &&
          !(word(subject.at(-1)) && word(span[k + subject.length]));
        if (bounded) at.push(k);
      }
      if (at.length > 0) return at;
      const onLine = text.indexOf(subject, text.lastIndexOf('\n', d.start) + 1);
      return onLine >= 0 ? [onLine - d.start] : [];
    };
    return forms.map((form) => {
      const set: Change[] = [];
      for (const subject of subjects) {
        for (const k of occurrences(subject)) {
          const start = d.start + k;
          const end = start + subject.length;
          if (set.some((c) => start < c.end && c.start < end)) continue;
          set.push({ file: d.file, start, end, text: form.replace('%', subject) });
        }
      }
      return set;
    });
  }
  const declare =
    /Declare "(\w+)" with (\w+)(?: or (\w+))? to choose (?:the division|its value)\.$/.exec(
      d.message,
    );
  if (declare !== null) {
    return [declare[2]!, declare[3]]
      .filter((t): t is string => t !== undefined)
      .map((t) => {
        const at = declarationAt(text, declare[1]!, d.start, t);
        return at === undefined ? [] : [{ file: d.file, ...at }];
      });
  }
  return undefined;
}

function divisionOperands(
  text: string,
  d: Line,
): { start: number; end: number; text: string }[] | undefined {
  const file = parseSourceFile('x.ts', text);
  let found: Node | undefined;
  const visit = (n: Node): void => {
    if (n.getStart(file) === d.start && n.getEnd() === d.start + d.length) found ??= n;
    else if (n.getStart(file) <= d.start && d.start < n.getEnd()) n.forEachChild(visit);
  };
  file.forEachChild(visit);
  let n = found;
  while (
    n !== undefined &&
    (isParenthesizedExpression(n) ||
      (isPrefixUnaryExpression(n) && n.operator === SyntaxKind.MinusToken))
  ) {
    n = isParenthesizedExpression(n) ? n.expression : n.operand;
  }
  if (n === undefined || !isBinaryExpression(n)) return undefined;
  return [n.left, n.right].map((x) => ({
    start: x.getStart(file),
    end: x.getEnd(),
    text: x.getText(file),
  }));
}

function applied(p: Program2, changes: readonly Change[]): Program2 | undefined {
  const one = (text: string, file: string): string | undefined => {
    const own = changes.filter((c) => c.file === file).sort((a, b) => b.start - a.start);
    for (let i = 1; i < own.length; i++) if (own[i]!.end > own[i - 1]!.start) return undefined;
    let out = text;
    for (const c of own) out = out.slice(0, c.start) + c.text + out.slice(c.end);
    return out;
  };
  const main = one(p.main, FILE);
  const lib = one(p.lib, LIB_FILE);
  return main === undefined || lib === undefined ? undefined : { main, lib };
}

export const CORPUS_SIZE = Number(process.env.DIFF_SIZE ?? 450);
const SEED = Number(process.env.DIFF_SEED ?? 1261);

describe('the written-integer rules hold over a generated corpus (issue 1261, D1)', () => {
  it(
    "compile() keeps TypeScript's value, the editor agrees, and every named edit set compiles",
    () => {
      const r = rng(SEED);
      const failures: string[] = [];
      let accepted = 0;
      let compared = 0;
      let edits = 0;
      let generics = 0;
      const leading = FIXED.map(([result, body, value, pre]) => ({
        source:
          `"use typeshade";\nconst K = 4;\n${pre ?? ''}export function t(ii: i32, vi: u32, f: f32): ${result} {\n` +
          `  ${body}\n}\n`,
        value,
        lib: 0,
      }));
      const show = (p: Program2): string =>
        p.main.includes('./lib.shade') ? `${p.main}--- lib.shade.ts\n${p.lib}` : p.main;
      for (let i = 0; i < leading.length + CORPUS_SIZE; i++) {
        const built = i < leading.length ? leading[i]! : new Program(r).build();
        if (process.env.DIFF_ONLY !== undefined && String(i) !== process.env.DIFF_ONLY) continue;
        const program: Program2 = { main: built.source, lib: LIBS[built.lib]! };
        const ours = compiled(program);
        if (ours.some((d) => d.code === 'TS8030')) continue;
        const theirs = editor(program);
        const keysOf = (ds: readonly Line[]) => ds.map(key).sort();
        if (JSON.stringify(keysOf(ours)) !== JSON.stringify(keysOf(theirs))) {
          failures.push(
            `halves #${String(i)}: compile ${keysOf(ours).join(' ; ')}\neditor ${keysOf(theirs).join(' ; ')}\n${show(program)}`,
          );
        }
        if (ours.length === 0) {
          accepted++;
          if (built.value === undefined) continue;
          let got: unknown;
          try {
            got = compile(program.main, { fileName: FILE, readDocument: readerOf(program) }).eval(
              't',
              [INPUTS.ii, INPUTS.vi, INPUTS.f],
            );
          } catch (e) {
            failures.push(`eval #${String(i)}: ${String(e)}\n${show(program)}`);
            continue;
          }
          compared++;
          const value = built.value;
          const exact = Number.isInteger(value) && Math.abs(value) <= 2 ** 24;
          const ok =
            typeof got === 'number' &&
            (program.main.includes('): f32 {') && !exact
              ? Math.fround(got) === Math.fround(value) ||
                Math.abs(Math.fround(got) - Math.fround(value)) <= 2 ** -21 * Math.abs(value)
              : got === value);
          if (!ok) {
            failures.push(
              `value #${String(i)}: oracle ${String(got)} TypeScript ${String(value)}\n${show(program)}`,
            );
          }
          continue;
        }
        const textOf = (file: string): string => (file === LIB_FILE ? program.lib : program.main);
        const changes: Change[] = [];
        const named = new Set<number>();
        let unreadable = false;
        ours.forEach((d, j) => {
          const c = editOf(textOf(d.file), d);
          if (c === 'unreadable') unreadable = true;
          else if (c !== undefined) {
            if (
              !changes.some(
                (x) =>
                  x.file === c.file && x.start === c.start && x.end === c.end && x.text === c.text,
              )
            ) {
              changes.push(c);
            }
            named.add(j);
          }
        });
        if (unreadable) {
          failures.push(
            `edit #${String(i)}: an edit names no place in the source\n${show(program)}`,
          );
        }
        const addedBy = (
          fixed: Program2,
          others: readonly Line[],
          touched?: ReadonlySet<string>,
        ): [string, Line[]][] => {
          const out: [string, Line[]][] = [];
          for (const [half, after] of [
            ['compile', compiled(fixed)],
            ['editor', editor(fixed)],
          ] as const) {
            const left = new Map<string, number>();
            for (const d of others) left.set(key(d), (left.get(key(d)) ?? 0) + 1);
            const added = after.filter((d) => {
              const n = left.get(key(d)) ?? 0;
              if (n === 0) return true;
              left.set(key(d), n - 1);
              return false;
            });
            const unmatched = others.filter((d) => {
              const n = left.get(key(d)) ?? 0;
              if (n === 0) return false;
              left.set(key(d), n - 1);
              return true;
            });
            const restated = (d: Line): boolean => {
              if (touched === undefined || touched.has(d.file)) return false;
              const at = unmatched.findIndex((o) => o.file === d.file && o.line === d.line);
              if (at < 0) return false;
              unmatched.splice(at, 1);
              return true;
            };
            out.push([half, added.filter((d) => !restated(d))]);
          }
          return out;
        };
        if (changes.length > 0) {
          edits++;
          const fixed = applied(program, changes);
          if (fixed === undefined) {
            failures.push(`edit #${String(i)}: two named edits overlap\n${show(program)}`);
          } else {
            for (const [half, added] of addedBy(
              fixed,
              ours.filter((_, j) => !named.has(j)),
              new Set(changes.map((c) => c.file)),
            )) {
              if (added.length > 0) {
                failures.push(
                  `edit #${String(i)} (${half}): ${added.map((d) => d.message).join(' | ')}\n${show(fixed)}`,
                );
              }
            }
          }
        }
        const mismatch = (d: Line): boolean =>
          /type mismatch|takes arguments of one type|^Cannot infer|this position takes an f32/i.test(
            d.message,
          );
        const NO_WRAP = "Declare the type of the division's operands to choose it.";
        for (let j = 0; j < ours.length; j++) {
          if (named.has(j)) continue;
          const only = ours[j]!;
          const others = ours.filter((_, k) => k !== j);
          if (ours.length > 1 && only.message.endsWith('to choose its value.')) continue;
          let offered = genericEdits(textOf(only.file), only);
          const noWrap = only.message.endsWith(NO_WRAP);
          if (noWrap) {
            const parts = divisionOperands(textOf(only.file), only);
            if (parts === undefined) continue;
            offered = ['f32', 'i32', 'u32'].map((t) =>
              parts.map((x) => ({
                file: only.file,
                start: x.start,
                end: x.end,
                text: `${t}(${x.text})`,
              })),
            );
          }
          if (offered === undefined) continue;
          generics++;
          let chose = 0;
          for (const set of offered) {
            const fixed = set.length === 0 ? undefined : applied(program, set);
            if (fixed === undefined) {
              if (!noWrap) {
                failures.push(
                  `generic #${String(i)}: a wrap names no operand of the span\n${show(program)}`,
                );
              }
              continue;
            }
            const ranges = editedRanges([FILE, LIB_FILE], set);
            const outside = (d: Line): boolean =>
              ranges.every(
                (x) => x.file !== d.file || d.start + d.length <= x.start || d.start >= x.end,
              );
            const undecided = (d: Line): boolean =>
              /does not say which (?:division it is|value it means)/.test(d.message) &&
              ranges.some(
                (x) => x.file === d.file && d.start <= x.start && x.end <= d.start + d.length,
              );
            let good = true;
            for (const [half, added] of addedBy(fixed, others)) {
              const bad = added.filter(
                (d) =>
                  (d.file === only.file && d.message === only.message) ||
                  undecided(d) ||
                  (!mismatch(d) && !outside(d)),
              );
              if (bad.length > 0) {
                good = false;
                if (!noWrap) {
                  failures.push(
                    `generic #${String(i)} (${half}): ${bad.map((d) => d.message).join(' | ')}\n${show(fixed)}`,
                  );
                }
              }
            }
            if (good) chose++;
          }
          if (noWrap && chose === 0) {
            failures.push(
              `no-wrap #${String(i)}: no type of the division's operands chooses it\n${show(program)}`,
            );
          }
        }
      }
      if (process.env.DIFF_OUT) writeFileSync(process.env.DIFF_OUT, failures.join('\n====\n'));
      const summary =
        `seed ${String(SEED)}: ${String(leading.length + CORPUS_SIZE)} programs, accepted ` +
        `${String(accepted)}, compared ${String(compared)}, edit sets ${String(edits)}, ` +
        `generic remedies ${String(generics)}, failures ${String(failures.length)}`;
      if (process.env.DIFF_SUMMARY) writeFileSync(process.env.DIFF_SUMMARY, `${summary}\n`);
      if (process.env.DIFF_VERBOSE) console.log(summary);
      expect(accepted).toBeGreaterThan(CORPUS_SIZE / 10);
      expect(compared).toBeGreaterThan(CORPUS_SIZE / 20);
      expect(failures).toEqual([]);
    },
    Number(process.env.DIFF_TIMEOUT ?? 120_000),
  );
});
