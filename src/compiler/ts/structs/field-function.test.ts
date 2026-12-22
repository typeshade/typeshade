import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../testing/both-halves.js';

const H = '"use typeshade";\n';
const FS =
  '\n@fragment export function fs(): location<0, vec4> { return vec4(go(1.), 0., 0., 1.); }';
const go = (body: string): string =>
  `\nfunction go(k: f32): f32 { const a = new A(); ${body} }${FS}`;

const spanOf = (source: string, halves: ReturnType<typeof bothRefuse>): string => {
  const d = halves.result.diagnostics[0]!;
  return source.slice(d.start!, d.start! + d.length!);
};

describe('a field that holds a function is a method of its class, as written', () => {
  it('a concise body under void that builds a value returns it, and is refused', () => {
    for (const [field, at] of [
      ['v = (): void => this.k * 2.;', 'this.k * 2.'],
      ['c = (): void => this.b() * 2.;', 'this.b() * 2.'],
    ] as const) {
      const name = field.slice(0, 1);
      const source = `${H}class A { k: f32 = 2.; b(): f32 { this.k += 1.; return this.k; } ${field} }${go(`a.${name}(); return a.k;`)}`;
      const halves = bothRefuse(
        source,
        'TS8003',
        `Function "A.${name}" returns void but returns a value of type f32: write ": f32" as its return type, or return nothing.`,
      );
      expect(spanOf(source, halves)).toBe(at);
    }
  });

  it('a concise body under void that calls a method that changes its object is refused', () => {
    bothRefuse(
      `${H}class A { k: f32 = 2.; b = (): void => { this.k += 1.; }; c = (): void => this.b(); }${go('a.c(); return a.k;')}`,
      'TS8035',
      '"A.b" changes its object and returns nothing; call it on its own line.',
    );
  });

  it('an assignment in parentheses is no statement', () => {
    bothRefuse(
      `${H}class A { k: f32 = 2.; set = (p: f32) => (this.k = p); }${go('a.set(k); return a.k;')}`,
      'TS8099',
      'Unsupported expression statement "(this.k = p)".',
    );
  });

  it('a path without a return is said at the name of the field', () => {
    const source = `${H}class A { k: f32 = 2.; f = (p: f32): f32 => { if (p > 1.) { return p; } }; }${go('return a.f(k);')}`;
    const halves = bothRefuse(
      source,
      'TS8021',
      'Function "A.f" returns f32 but a path reaches the end of its body without a "return". Return a value on every path.',
    );
    expect(spanOf(source, halves)).toBe('f32');
  });

  it('a concise body that assigns runs as a statement, and one that returns a value returns it', () => {
    const { result, editor } = bothHalves(
      `${H}class A { k: f32 = 2.; set = (p: f32) => this.k = p; twice = (): f32 => this.k * 2.; }${go('a.set(k); return a.twice();')}`,
    );
    expect(result.diagnostics).toEqual([]);
    expect(editor).toEqual([]);
    expect(result.wgsl).toContain('(*self_).k = p;');
  });
});
