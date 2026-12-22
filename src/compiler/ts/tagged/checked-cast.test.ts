import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { collectCheckSites } from '../../../core/check-sites.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { packModule } from '../pack.js';

const shapes = `abstract class Shape {
  r: f32 = 1;
  abstract area(): f32;
}
class Disc extends Shape {
  area(): f32 { return 3. * this.r * this.r; }
}
class Square extends Shape {
  side: f32 = 2;
  area(): f32 { return this.side * this.side; }
}
`;
const program = (body: string) => `"use typeshade";
${shapes}
@fragment export function fs(): vec4 { ${body} }
`;
const cast = (make: string) =>
  program(`const s: Shape = ${make}; const q = s as Square; return vec4(q.side, 0., 0., 1.);`);

describe('an unproved downcast reads the tag', () => {
  it('gives the value when the tag names the class', () => {
    const both = bothHalves(cast('new Square()'));
    expect(both.editor).toEqual([]);
    for (const run of [compileModule, compileModuleJs])
      expect(run(both.result.module).fns.fs!(), run.name).toEqual([2, 0, 0, 1]);
  });

  it('throws a TypeError that names the class and the line', () => {
    const both = bothHalves(cast('new Disc()'));
    expect(both.editor).toEqual([]);
    for (const run of [compileModule, compileModuleJs])
      expect(() => run(both.result.module).fns.fs!(), run.name).toThrow(
        new TypeError('a value of class Disc is not a Square (a.shade.ts:14)'),
      );
  });

  it('is no longer refused by the front end', () => {
    const both = bothHalves(cast('new Disc()'));
    expect(both.compiler.filter((d) => d.includes('TS8099'))).toEqual([]);
  });

  it('lists the checked operation in the site table', () => {
    const both = bothHalves(cast('new Square()'));
    expect(collectCheckSites(both.result.module.funcs)).toEqual([
      { site: 0, file: 'a.shade.ts', line: 14, operation: 'as Square' },
    ]);
  });

  it('gives a program with no checked operation an empty site table', () => {
    const both = bothHalves(program('return vec4(1.);'));
    expect(collectCheckSites(both.result.module.funcs)).toEqual([]);
  });
});

describe('a manifest of a program with an unproved downcast', () => {
  it('is refused by packModule as not supported yet, and the editor takes the program', () => {
    const both = bothHalves(cast('new Disc()'));
    expect(both.editor).toEqual([]);
    expect(() => packModule(both.result.module)).toThrow(
      /packModule\(\): a program with an unproved "as" cast is not supported yet in a manifest/,
    );
  });

  it('packs a program with no checked operation', () => {
    const both = bothHalves(program('return vec4(1.);'));
    expect(packModule(both.result.module).wgsl).toContain('fn fs');
  });
});
