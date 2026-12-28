import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { fp64Lower } from '../fp64-lower.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import type { Expr, FuncDecl, Stmt } from '../../ir/index.js';

const DECLARED = `"use typeshade";
class Camera { eye: vec3f64; scale: f64; }
declare const camera: uniform<Camera>;
declare const xs: storage<array<f64>>;
`;

const settles = (x: Expr): boolean => x.op === 'call' && /^df64_([vm]\d_)?settle$/.test(x.fn);

interface Settled {
  readonly before: number;
  readonly inside: number;
}

function settled(f: FuncDecl): Settled {
  const count = { before: 0, inside: 0 };
  const visit = (s: Stmt, inLoop: boolean): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (settles(x)) count[inLoop || s.s === 'for' ? 'inside' : 'before']++;
        }),
      (child) => visit(child, inLoop || (s.s === 'for' && child !== s.init)),
    );
  f.body.forEach((s) => visit(s, false));
  return count;
}

const settledIn = (body: string, flavor: 'float' | 'integer' = 'float'): Settled => {
  const { module } = bothTake(`${DECLARED}
export function k(a: f64, b: f64, v: vec3f64, m: mat2<f64>, n: i32): f64 {
${body}
}
`).result;
  return settled(fp64Lower(module, { flavor }).funcs.find((f) => f.name === 'k')!);
};

const ONCE_BEFORE: Readonly<Record<string, string>> = {
  'a variable that starts from an argument':
    'let s = a; for (let i = 0; i < n; i++) { s -= s * s; } return s;',
  'a variable that starts from a loaded element':
    'let s = xs[0]; for (let i = 0; i < n; i++) { s = s - s * s; } return s;',
  'a variable that a later assignment starts':
    'let s = a * b; s = b; for (let i = 0; i < n; i++) { s -= s * s; } return s;',
  'a vector': 'let p = v; for (let i = 0; i < n; i++) { p = p - p * p; } return p.x;',
  'a matrix': 'let q = m; for (let i = 0; i < n; i++) { q = q - q * q; } return q[0].x;',
  'a lane of a vector': 'let p = v; for (let i = 0; i < n; i++) { p.x -= p.y * p.y; } return p.x;',
  'the counter of the loop':
    'let s = a * b; for (let t = a; t > 0.; t -= 1.) { s += t; } return s;',
  'a constant that the loop only reads':
    'const e = a; let s = a * b; for (let i = 0; i < n; i++) { s = s * s - e; } return s;',
  'a copy that the loop makes':
    'let s = a; let r = a * b; for (let i = 0; i < n; i++) { const t = s; r = r * r - t; s = r * r; } return r;',
  'a value read behind a condition':
    'let s = a; for (let i = 0; i < n; i++) { if (i > 2) { s = 1. - s; } } return s;',
  'a value read by a builtin':
    'let s = a; for (let i = 0; i < n; i++) { s = round(s) * b; } return s;',
};

describe('a loop that cancels a loaded value', () => {
  it.each(Object.entries(ONCE_BEFORE))('computes its low word once, before it: %s', (_, body) => {
    expect(settledIn(body)).toEqual({ before: 1, inside: 0 });
  });

  it('computes both of two variables that it swaps, before it', () => {
    const body =
      'let p = a; let q = b; for (let i = 0; i < n; i++) { const t = p; p = q; q = t - q; } return p;';
    expect(settledIn(body)).toEqual({ before: 2, inside: 0 });
  });

  it('computes a value that the outer loop loads, before the inner one', () => {
    const body = `let s = f64(0);
  for (let i = 0; i < n; i++) {
    let x = xs[i];
    for (let j = 0; j < n; j++) { x = x - x * x; }
    s += x;
  }
  return s;`;
    expect(settledIn(body)).toEqual({ before: 0, inside: 1 });
    const { module } = bothTake(`${DECLARED}export function k(n: i32): f64 {\n${body}\n}\n`).result;
    const k = fp64Lower(module).funcs.find((f) => f.name === 'k')!;
    const outer = k.body.find((s) => s.s === 'for')!;
    const load = outer.s === 'for' ? outer.body[0]! : undefined;
    expect(load?.s === 'var' && settles(load.init!)).toBe(true);
  });

  it('leaves in the loop what the loop itself loads', () => {
    const sum = 'let s = f64(0); for (let i = 0; i < n; i++) { s = xs[i] - s; } return s;';
    expect(settledIn(sum)).toEqual({ before: 0, inside: 1 });
    const taken = 'let s = a; for (let i = 0; i < n; i++) { s = 1. - s; s = xs[i]; } return s;';
    expect(settledIn(taken)).toEqual({ before: 0, inside: 1 });
  });

  it('computes nothing where the loop cancels no loaded value', () => {
    const body = 'let s = a; for (let i = 0; i < n; i++) { s = s * s + b; } return s;';
    expect(settledIn(body)).toEqual({ before: 0, inside: 0 });
  });

  it('computes nothing on the integer flavor', () => {
    for (const body of Object.values(ONCE_BEFORE))
      expect(settledIn(body, 'integer')).toEqual({ before: 0, inside: 0 });
  });
});
