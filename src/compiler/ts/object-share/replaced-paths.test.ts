import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt } from '../../../core/passes/opt/optimize.js';
import { bothHalves } from '../../../testing/both-halves.js';
import {
  agreesWithTypeScript,
  fragmentProgram,
  typescriptValue,
} from '../../../testing/typescript-value.js';
import { TS_CODES } from '../codes.js';
import { compile } from '../compile.js';

// Verifies: Rule 8.25

const REPLACES = {
  '.q': '[new Cell(), new Cell()]',
  '.q[0]': 'new Cell()',
  '.q[1]': 'new Cell()',
  '.q[0].inner': 'new In()',
  '.q[1].inner': 'new In()',
  '.one': 'new Cell()',
  '.one.inner': 'new In()',
} as const;

const NAMES = ['.q', '.q[0]', '.q[0].inner', '.q[1]', '.one', '.one.inner'] as const;

const classes = (path: keyof typeof REPLACES): string => `class In { w: f32 = 1.; }
class Cell { v: f32 = 2.; inner: In = new In(); }
class Host {
  q: array<Cell, 2> = [new Cell(), new Cell()];
  one: Cell = new Cell();
  put(): void { this${path} = ${REPLACES[path]}; }
  again(): void { this.put(); }
  set next(x: f32) { this${path} = ${REPLACES[path]}; }
}
class Holder { h: Host = new Host(); }
function put(p: Host): void { p${path} = ${REPLACES[path]}; }
function same(p: Host): Host { return p; }
function handOn(p: Host): void { put(p); }
function through(p: Host): void { const n = same(p); put(n); }
function held(p: Holder): void { put(p.h); }
function each(p: array<Host, 2>): void { p.forEach(put); }
function turn(p: Host, n: u32): void { if (n > 0) { put(p); } }
`;

const CALLS = [
  'put(h);',
  'put(same(h));',
  'handOn(h);',
  'handOn(same(h));',
  'through(h);',
  'h.put();',
  'h.again();',
  'h.next = 1.;',
  'hs.forEach(put);',
  'each(hs);',
  'for (const x of hs) { put(x); }',
  'for (let i: u32 = 0; i < 2; i++) { put(hs[i]); }',
  'turn(h, 1);',
] as const;

const READ: Readonly<Record<string, string>> = {
  '.q': '[0].v',
  '.q[0]': '.v',
  '.q[0].inner': '.w',
  '.q[1]': '.inner.w',
  '.one': '.inner.w',
  '.one.inner': '.w',
};

const body = (name: string, call: string): string =>
  `const hs: array<Host, 2> = [new Host(), new Host()];
   const h = hs[0];
   h.q[0].v = 3.; h.q[1].v = 5.; h.one.v = 7.;
   h.q[0].inner.w = 11.; h.q[1].inner.w = 13.; h.one.inner.w = 17.;
   const n = h${name};
   ${call}
   return n${READ[name]!} * 1000. + h.q[0].v * 100. + h.q[1].v * 10. + h.one.v + h.q[0].inner.w * 0.5;`;

const steps = (path: string): readonly string[] => path.match(/\w+/g)!;

const names = (replaced: string, name: string): boolean =>
  steps(replaced).every((step, i) => step === steps(name)[i]);

const REFUSED = [TS_CODES.UNSUPPORTED];

const outcome = (source: string): number | readonly string[] => {
  const { diagnostics, module } = compile(source);
  const errors = diagnostics.filter((d) => d.category === 'error').map((d) => String(d.code));
  if (errors.length > 0) return [...new Set(errors)];
  return compileModule(optimizeAt(module, 'O2'), { precision: 'f32' }).fns['f']!() as number;
};

describe('a name over a call that replaces a place of the same object', () => {
  for (const path of Object.keys(REPLACES) as (keyof typeof REPLACES)[])
    for (const name of NAMES)
      it(`"h${name}" over a call that replaces "h${path}"`, () => {
        const [first] = CALLS;
        if (names(path, name)) {
          const { compiler, editor } = bothHalves(
            fragmentProgram(body(name, first), classes(path)),
          );
          expect(compiler.length).toBe(1);
          expect(editor).toEqual(compiler);
        } else agreesWithTypeScript(body(name, first), classes(path));
        for (const call of CALLS) {
          const source = fragmentProgram(body(name, call), classes(path));
          const want = names(path, name) ? REFUSED : typescriptValue(source);
          expect([call, outcome(source)]).toEqual([call, want]);
        }
      });
});
