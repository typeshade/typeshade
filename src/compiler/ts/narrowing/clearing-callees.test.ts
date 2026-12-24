// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';

const MEMBERS: readonly (readonly [string, (effect: string) => string])[] = [
  ['a method', (e) => `u(): f32 { ${e} return 1.; } t(): f32 { return this.u(); }`],
  ['a private method', (e) => `#u(): f32 { ${e} return 1.; } t(): f32 { return this.#u(); }`],
  ['a getter', (e) => `get u(): f32 { ${e} return 1.; } t(): f32 { return this.u; }`],
  ['a private getter', (e) => `get #u(): f32 { ${e} return 1.; } t(): f32 { return this.#u; }`],
  ['a setter', (e) => `set u(k: f32) { ${e} } t(): f32 { this.u = 1.; return 1.; }`],
  ['a private setter', (e) => `set #u(k: f32) { ${e} } t(): f32 { this.#u = 1.; return 1.; }`],
  ['an arrow field', (e) => `u = (): f32 => { ${e} return 1.; }; t(): f32 { return this.u(); }`],
  [
    'a private arrow field',
    (e) => `#u = (): f32 => { ${e} return 1.; }; t(): f32 { return this.#u(); }`,
  ],
  [
    'an accessor in a compound assignment',
    (e) =>
      `z: f32 = 1.; get u(): f32 { return this.z; } set u(k: f32) { ${e} } t(): f32 { this.u += 1.; return 1.; }`,
  ],
  [
    'a private accessor in ++',
    (e) =>
      `z: f32 = 1.; get #u(): f32 { return this.z; } set #u(k: f32) { ${e} } t(): f32 { this.#u++; return 1.; }`,
  ],
];

const clears = (classes: string): void => {
  agreesWithTypeScript(
    'const w = new W(); const m = (): f32 => w.t(); w.l = [2., 3.]; m(); return (w.l ?? [6., 7.])[1];',
    classes,
  );
};

const refusesTheWrite = (classes: string): void => {
  const { compiler, editor } = bothHalves(
    `"use typeshade";\n${classes}class W { ks: array<K, 2> | undefined = [new K(), new K()]; q: f32 = 1.; }\n` +
      'export function f(): f32 { const w = new W(); const step = (): void => { if (w.q > 5.) { w.ks = undefined; } }; ' +
      'const go = (): i32 => { if (w.ks !== undefined) { return i32(w.ks[1].t()); } return 1; }; ' +
      'w.ks = [new K(), new K()]; step(); return (w.ks ?? [new K(), new K()])[go()].v; }\n',
  );
  for (const half of [compiler, editor])
    expect(half.join()).toContain('TS8099: "go()" may write into the value that');
};

describe('a store behind each kind of callee is found (issue 3220)', () => {
  const field = 'l: array<f32, 2> | undefined = [1., 1.];';
  const clear = 'this.l = undefined;';
  const write = 'this.v = 9.;';
  for (const [label, member] of MEMBERS)
    it(`${label}: the clear and the write`, () => {
      clears(`class W { ${field} ${member(clear)} }\n`);
      refusesTheWrite(`class K { v: f32 = 1.; ${member(write)} }\n`);
    });

  it('super: the clear and the write', () => {
    clears(
      `class B { ${field} u(): f32 { ${clear} return 1.; } }\nclass W extends B { t(): f32 { return super.u(); } }\n`,
    );
    refusesTheWrite(
      `class B { v: f32 = 1.; u(): f32 { ${write} return 1.; } }\nclass K extends B { t(): f32 { return super.u(); } }\n`,
    );
  });

  it('a member of a mixin: the clear and the write', () => {
    const mixed = (name: string, body: string, effect: string): string =>
      `type C<T> = new (...args: any[]) => T;\nclass B { ${body} }\n` +
      `function Mix<T extends C<B>>(X: T) { return class extends X { t(): f32 { ${effect} return 1.; } }; }\n` +
      `class ${name} extends Mix(B) {}\n`;
    clears(mixed('W', field, clear));
    refusesTheWrite(mixed('K', 'v: f32 = 1.;', write));
  });

  it('an element that a ?:, a function, a method or a getter hands on: the write', () => {
    for (const read of [
      'w.q < 5. ? choice : one',
      'id(choice)',
      'other(choice)',
      'named(choice)',
      'choice.self()',
      'choice.me',
    ]) {
      const choice = '(w.ks ?? two)[1]';
      const { compiler, editor } = bothHalves(
        '"use typeshade";\nclass K { v: f32 = 1.; self(): K { return this; } get me(): K { return this; } }\n' +
          'class W { ks: array<K, 2> | undefined = [new K(), new K()]; q: f32 = 1.; }\n' +
          'function id(o: K): K { return o; }\ntype vec2k = K;\nfunction named(o: K): vec2k { return o; }\nfunction rd(o: K, k: f32): f32 { return o.v * 10. + k; }\n' +
          'export function f(): f32 { const w = new W(); const other = id; const one = new K(); const two = [new K(), new K()]; ' +
          'const step = (): void => { if (w.q > 5.) { w.ks = undefined; } }; ' +
          'const go = (): f32 => { if (w.ks !== undefined) { w.ks[1].v = 9.; } return 1.; }; ' +
          `w.ks = [new K(), new K()]; step(); return rd(${read.replace('choice', choice)}, go()); }\n`,
      );
      for (const half of [compiler, editor])
        expect(half.join()).toContain('TS8099: "go()" may write into the value that');
    }
  });

  it('a default of a parameter: the write', () => {
    const { compiler, editor } = bothHalves(
      `"use typeshade";\nclass W { ${field} }\nlet shared: array<f32, 2> = [3., 4.];\n` +
        'function wr(): f32 { shared[1] = 9.; return 1.; }\nfunction at(k: f32 = wr()): i32 { return 1; }\n' +
        'export function f(): f32 { const w = new W(); const m = (): void => { w.l = undefined; }; w.l = [2., 3.]; m(); return (w.l ?? shared)[at()]; }\n',
    );
    for (const half of [compiler, editor])
      expect(half.join()).toContain('TS8099: "at()" may write into the value that');
  });

  it('a function of a namespace: the clear', () => {
    agreesWithTypeScript(
      'const w = new W(); const m = (): f32 => N.u(w); w.l = [2., 3.]; m(); return (w.l ?? [6., 7.])[1];',
      `class W { ${field} }\nnamespace N { export function u(w: W): f32 { w.l = undefined; return 1.; } }\n`,
    );
  });
});
