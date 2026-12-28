// Verifies: Rule 8.12, Rule 3.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../../core/passes/opt/optimize.js';
import { bothTake } from '../../../testing/both-halves.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];
const FEW_SECONDS = 10_000;

const readingOf = (source: string): { wgsl: string; values: number[] } => {
  const { result } = bothTake(`"use typeshade";\n${source}`);
  const values = LEVELS.map((level) =>
    (
      compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns['t'] as (
        x: number,
      ) => number
    )(0),
  );
  return { wgsl: result.wgsl!, values };
};

const handedOver = (member: string, read: string): string => `let r: f32 = 0.;
class D {
  t: f32;
  constructor() { this.t = 1.; this.w(); }
  ${member}
  q(): f32 { return 2.; }
  use(o: D): f32 { return ${read}; }
  w(): void {}
}
class E extends D {
  c: f32 = 3.;
  override q(): f32 { return 20.; }
  override w(): void { r = this.use(this); }
}
export function t(x: f32): f32 { const e = new E(); return r; }`;

const handedLater = (member: string, read: string): string => `class D {
  t: f32 = 1.;
  ${member}
  q(): f32 { return 2.; }
  use(o: D): f32 { return ${read}; }
}
class E extends D { c: f32 = 3.; override q(): f32 { return this.c; } }
export function t(x: f32): f32 { const a = new D(); return a.use(new E()) + a.use(a) * 100.; }`;

const METHOD = '#p(): f32 { return this.t; }';
const GETTER = 'get #p(): f32 { return this.t + this.q(); }';

describe('a private member of a parameter that holds a class below (Rule 8.12)', () => {
  it.each([
    ['a method, while the base is built', handedOver(METHOD, 'o.#p()'), 1],
    ['a getter, while the base is built', handedOver(GETTER, 'o.#p'), 21],
    ['a field, while the base is built', handedOver('#p: f32 = 9.;', 'o.#p'), 9],
    ['a method', handedLater(METHOD, 'o.#p()'), 101],
    ['a getter', handedLater(GETTER, 'o.#p'), 304],
  ])(
    '%s',
    (_, source, expected) => {
      const { wgsl, values } = readingOf(source);
      expect(wgsl).not.toContain('#');
      expect(values).toEqual([expected, expected, expected]);
    },
    FEW_SECONDS,
  );

  it(
    'names the function that picks by the tag without the "#"',
    () => {
      const { wgsl } = readingOf(handedLater(METHOD, 'o.#p()'));
      expect(wgsl).toMatch(/fn D_dispatch_method_p\w*\(/);
      expect(readingOf(handedLater(GETTER, 'o.#p')).wgsl).toMatch(/fn D_dispatch_get_p\w*\(/);
    },
    FEW_SECONDS,
  );
});
