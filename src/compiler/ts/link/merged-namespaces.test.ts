import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import {
  bothHalves,
  bothRefuse,
  bothTake,
  type BothHalvesOptions,
} from '../../../testing/both-halves.js';

const D = '"use typeshade";\n';
const BAD = 'export const s = "abc";';

const linked = (library: string): BothHalvesOptions => ({
  compile: {
    readDocument: (name) => (name.endsWith('l.shade.ts') ? `${D}${library}` : undefined),
  },
});

const program = (name: string, value: string): string =>
  `${D}import { ${name} } from './l.shade.ts';\nexport function g(): f32 { return ${value}; }\n`;

const gives = (name: string, value: string, library: string, want: number): void => {
  const { result } = bothTake(program(name, value), linked(library));
  expect(compileModule(result.module).fns['g']!()).toBe(want);
};

describe('a namespace merged with a name that the program imports', () => {
  const fn = 'export function k(a: f32): f32 { return a + 1.; }\n';
  const cls = (members: string): string => `export class k { ${members} }\n`;

  it('stops nothing where the program reads nothing of it', () => {
    const bad = `export namespace k { ${BAD} }`;
    gives('k', 'k(1.)', fn + bad, 2);
    gives('k', 'k.v', cls('static v: f32 = 2.;') + bad, 2);
    gives('k', 'new k().v', cls('v: f32 = 2.;') + bad, 2);
    gives('k', 'f32(k.A)', `export enum k { A = 1 }\n${bad}`, 1);
  });

  it('is linked where a name reaches it', () => {
    const good = 'export namespace k { export const q: f32 = 5.; }';
    gives('k', 'k(1.) + k.q', fn + good, 7);
    gives('k', 'k.r()', cls('static r(): f32 { return k.q; }') + good, 5);
    gives('j', 'j(1.)', `export function j(a: f32): f32 { return a + k.q; }\n${fn}${good}`, 6);
    gives(
      'C',
      'C.m(1.)',
      'export class A { static m(a: f32): f32 { return a; } }\nexport class B extends A {}\n' +
        'export namespace B { export function m(a: f32): f32 { return a + 7.; } }\n' +
        'export class C extends B {}',
      8,
    );
  });

  it('is linked where only a type names a class of it', () => {
    const space = 'export namespace k { export class C { x: f32; } }\n';
    const taking = 'function q(c: k.C): f32 { return c.x; }\n';
    for (const library of [fn, cls('v: f32;'), 'export enum k { A = 1 }\n']) {
      const { result } = bothTake(
        `${program('k', 'q({ x: 4. })')}${taking}`,
        linked(library + space),
      );
      expect(compileModule(result.module).fns['g']!()).toBe(4);
      gives('q', 'q({ x: 4. })', `${library}${space}export ${taking}`, 4);
    }
  });

  it('is linked where its export is assigned to an accessor of the class', () => {
    const library =
      'export class A { static get v(): f32 { return 1.; } }\nexport class k extends A {}\n' +
      'export namespace k { export const v: f32 = 9.; }';
    const sentence =
      'JavaScript assigns the exported "k.v" to the class, and "A" declares "v" as a getter with ' +
      'no setter, so it throws a TypeError. Rename one of them.';
    bothRefuse(`${D}${library}`, 'TS8035', sentence);
    const { compiler } = bothHalves(program('k', 'k.v'), linked(library));
    expect(compiler).toEqual([`typeshade TS8035: ${sentence}`]);
  });
});
