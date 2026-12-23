import type { NamedExports } from 'typescript/ast';
import { isExportDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from './program/source-file.js';
import { describe, expect, it } from 'bun:test';
import type { generateModuleJs } from '../../core/cpu-codegen.js';
import type { Pack } from '../../core/manifest.js';
import type { FaceExport } from './host-face-contracts.js';
import { moduleText } from './host-module.js';
import { hostFace } from './host-face.js';

const GEN = { decls: [], fns: [], constIds: new Map(), fallbacks: [] } as unknown as ReturnType<
  typeof generateModuleJs
>;

const PACK = { overrides: [] } as unknown as Pack;

const textOf = (name: string): string =>
  moduleText(
    'm',
    [{ kind: 'never', name, reason: 'why' } as FaceExport],
    GEN,
    'typeshade/runtime/internal',
    '',
    undefined,
    PACK,
    new Map(),
  ).code;

describe('the generated module', () => {
  it.each([['a b'], ['a }; globalThis.__X = 1; export { __ts_x0 as b'], ['']])(
    'is not written for the export name %j, which is no identifier',
    (name) => {
      expect(() => textOf(name)).toThrow();
    },
  );

  it.each([['g'], ['class'], ['$a_1']])('exports a name that is an identifier: %s', (name) => {
    const sf = parseSourceFile('m.mjs', textOf(name));
    const exported = sf.statements.filter(isExportDeclaration);
    expect(exported).toHaveLength(1);
    const clause = exported[0]!.exportClause as NamedExports;
    expect(clause.elements.map((e) => e.name.getText(sf))).toEqual([name]);
  });
});

const SITE_SOURCE = `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
export function fill(ys: array<f32>, v: f32) {
  for (let i: u32 = 0; i < ys.length; i++) {
    ys[i] = v;
  }
}
export function twin(ys: array<f32>): f32[] {
  const out = new Array<f32>(2).fill(0.);
  for (let k: u32 = 0; k < 2; k++) {
    out[k] = ys[k];
  }
  return out;
}
@compute([1]) export function bump(gid: builtin<"global_invocation_id">) {
  xs[gid.x] = xs[gid.x] + 1.0;
}
@fragment export function show(p: builtin<"position">): vec4 {
  return vec4(xs[u32(p.x)], 0., 0., 1.);
}
`;

describe('a generated host function', () => {
  const returns = (): string[] => {
    const face = hostFace(SITE_SOURCE, {
      fileName: '/app/m.shade.ts',
      runtime: 'typeshade/runtime/internal',
    });
    expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    return face.code!.split('\n').filter((l) => /^\s*return \S+\.call[A-Z]/.test(l));
  };

  it.each([
    [
      'callKernel',
      /, __ts_reads\d+, __ts_rt\.siteWanted\(__ts_e\d+\.params, \[[^\]]*\]\) \? new Error\(\) : undefined\);$/,
    ],
    [
      'callMadeKernel',
      /, __ts_reads\d+, __ts_rt\.siteWanted\(undefined, \[[^\]]*\]\) \? new Error\(\) : undefined\);$/,
    ],
    [
      'callCompute',
      /, __ts_reads\d+, __ts_rt\.siteWantedFor\(__ts_e\d+\.bindings, bindings\) \? new Error\(\) : undefined\);$/,
    ],
    ['callDraw', /, __ts_reads\d+, new Error\(\)\);$/],
  ])('passes its own site to %s as the last argument, made in its own frame', (call, last) => {
    const mine = returns().filter((l) => l.includes(`.${call}(`));
    expect(mine.length).toBeGreaterThan(0);
    for (const line of mine) expect(line).toMatch(last);
  });
});

const RESULTS_SOURCE = `"use typeshade";
export class Body {
  mass: f32 = 0.;
}
export interface Plain {
  w: f32;
}
export function bodies(xs: array<f32>): array<Body, 2> {
  return [{ mass: xs[0] }, { mass: xs[0] }];
}
export function plains(xs: array<f32>): array<Plain, 2> {
  return [{ w: xs[0] }, { w: xs[0] }];
}
export function made(xs: array<f32>): Body[] {
  const out = new Array<Body>(2).fill({ mass: 0. });
  for (let k: u32 = 0; k < 2; k++) {
    out[k] = { mass: xs[k] };
  }
  return out;
}
export function scalars(xs: array<f32>): array<f32, 2> {
  return [xs[0], xs[0]];
}
`;

describe('the face of a kernel function', () => {
  const faces = (source: string): string[] => {
    const face = hostFace(source, {
      fileName: '/app/m.shade.ts',
      runtime: 'typeshade/runtime/internal',
    });
    expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    return face.code!.split('\n').filter((l) => /^const __ts_e\d+ = /.test(l));
  };
  const faceOf = (lines: readonly string[], name: string): string =>
    lines.find((l) => l.includes(`"name":"${name}"`))!;

  it('names the maker of a Buffer of structs where the result holds an array of structs', () => {
    const lines = faces(RESULTS_SOURCE);
    for (const name of ['bodies', 'plains', 'made'])
      expect(faceOf(lines, name)).toContain('structResults: __ts_rt.structResults }');
    expect(faceOf(lines, 'scalars')).not.toContain('structResults');
  });

  it('names it in a module that exports no class', () => {
    const lines = faces(
      RESULTS_SOURCE.replace('export class', 'class').replace(
        /export function (bodies|made)[^]*?\n}\n/g,
        '',
      ),
    );
    expect(faceOf(lines, 'plains')).toMatch(
      /\{ \.\.\..*, structResults: __ts_rt\.structResults \};$/,
    );
    expect(faceOf(lines, 'plains')).not.toContain('P: () => __ts_P');
  });
});
