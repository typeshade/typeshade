import { describe, it, expect } from 'bun:test';
import {
  type Files,
  type Said,
  A,
  B,
  C,
  VS,
  NO_LOCATION,
  compilerSays,
  editorSays,
  opened,
} from './program-refusal-location-fixtures.js';
import { bothSay, check } from '../cli/program-refusal-location-fixtures.js';

const FRAG = '/p/frag.shade.ts';
const HEAD = '"use typeshade";\n';
const HALF = `${HEAD}export interface FsIn {
  n: vec3;
}
@fragment
export function fs(v: FsIn): vec4 {
  return vec4(v.n, 1.);
}
`;
const GIVES_N = VS.replace('  uv: vec2;\n', '  uv: vec2;\n  n: vec3;\n').replace(
  '0.) };',
  '0.), n: vec3(0.) };',
);
const SECOND = VS.replaceAll('VsOut', 'Vs2Out').replace('vs(', 'vs2(');

const alone: Said = { ...NO_LOCATION, file: 'frag.shade.ts', at: 'n: vec3;', related: [] };
const atResult: Said = {
  ...NO_LOCATION,
  at: 'VsOut',
  related: ['frag.shade.ts: n: vec3;'],
};
const reExports = (from: string, names = 'fs'): string => `export { ${names} } from "${from}";\n`;

describe('the vertex results that refuse an imported fragment entry (#1212)', () => {
  it('stand in the file of the vertex entry, on its result type', () => {
    const files = { [FRAG]: HALF, [B]: `${HEAD}${reExports('./frag.shade.ts')}${VS}` };
    const own = compilerSays(files, FRAG);
    expect(own).toEqual([alone]);
    expect(compilerSays(files, B)).toEqual([atResult]);
    bothSaySites(files, { [FRAG]: [alone], [B]: [atResult] }, 2);
  });

  it('a vertex entry that gives the field: the program is taken, and the half shows its own error', () => {
    const files = { [FRAG]: HALF, [B]: `${HEAD}${reExports('./frag.shade.ts')}${GIVES_N}` };
    bothSay(files, { [FRAG]: [alone] });
  });

  it('a location on the field, which a vertex entry gives, settles both files', () => {
    const files = {
      [FRAG]: HALF.replace('n: vec3', 'n: location<1, vec3>'),
      [B]: `${HEAD}${reExports('./frag.shade.ts')}${GIVES_N}`,
    };
    bothSay(files, {});
  });

  it('through a re-export of a re-export, refused and valid', () => {
    const middle = `${HEAD}${reExports('./frag.shade.ts')}`;
    const files = (vertex: string): Files => ({
      [FRAG]: HALF,
      [C]: middle,
      [B]: `${HEAD}${reExports('./c.shade.ts')}${vertex}`,
    });
    bothSaySites(files(VS), { [FRAG]: [alone], [C]: [alone], [B]: [atResult] }, 2);
    bothSay(files(GIVES_N), { [FRAG]: [alone], [C]: [alone] });
  });

  it('through a package, refused and valid: the check shows the error of the package too', () => {
    const PACKAGE = '/p/node_modules/shade-half';
    const files = (vertex: string): Files => ({
      [`${PACKAGE}/package.json`]: JSON.stringify({
        name: 'shade-half',
        version: '0.1.0',
        type: 'module',
        exports: { '.': './frag.shade.ts' },
      }),
      [`${PACKAGE}/frag.shade.ts`]: HALF,
      [B]: `${HEAD}${reExports('shade-half')}${vertex}`,
    });
    for (const [vertex, want] of [
      [VS, [atResult]],
      [GIVES_N, []],
    ] as const) {
      const program = files(vertex);
      expect(compilerSays(program, B)).toEqual([...want]);
      expect(editorSays(opened(program), program, B)).toEqual([...want]);
      const ran = check(program);
      expect(ran.status, ran.text).toBe(1);
      expect(ran.text.match(/ - error /g) ?? [], ran.text).toHaveLength(want.length + 1);
    }
  });

  it('a parameter with no struct reads the same', () => {
    const message =
      '"n" has no location and the vertex results give "n" none: write location<n, T> on it.';
    const files = {
      [FRAG]: `${HEAD}@fragment\nexport function fs(n: vec3): vec4 {\n  return vec4(n, 1.);\n}\n`,
      [B]: `${HEAD}${reExports('./frag.shade.ts')}${VS}`,
    };
    const own: Said = { ...alone, message, at: 'n: vec3' };
    const above: Said = { ...atResult, message, related: ['frag.shade.ts: n: vec3'] };
    bothSaySites(files, { [FRAG]: [own], [B]: [above] }, 2);
  });

  it('a file above the refused program shows nothing, also with a second vertex entry', () => {
    const files = (own: string): Files => ({
      [FRAG]: HALF,
      [B]: `${HEAD}${reExports('./frag.shade.ts')}${VS}`,
      [A]: `${HEAD}${reExports('./b.shade.ts', 'fs, vs')}${own}`,
    });
    for (const own of ['', SECOND])
      bothSaySites(files(own), { [FRAG]: [alone], [B]: [atResult], [A]: [atResult] }, 2);
  });

  it('a file above that brings another vertex entry in place of it has a mistake of its own', () => {
    const files = {
      [FRAG]: HALF,
      [B]: `${HEAD}${reExports('./frag.shade.ts')}${VS}`,
      [A]: `${HEAD}${reExports('./b.shade.ts')}${SECOND}`,
    };
    const above: Said = { ...atResult, file: 'a.shade.ts', at: 'Vs2Out' };
    bothSaySites(files, { [FRAG]: [alone], [B]: [atResult], [A]: [above] }, 3);
  });

  const BRINGS = `${HEAD}${reExports('./b.shade.ts', 'vs')}${reExports('./frag.shade.ts')}`;

  it('a file above one that brings the entries together shows nothing, in either order', () => {
    const inC: Said = { ...atResult, file: 'c.shade.ts', at: 'vs' };
    const other = SECOND.replace('vs2', 'vt').replaceAll('Vs2Out', 'VtOut');
    const T = '/p/t.shade.ts';
    const above = [
      `${reExports('./c.shade.ts', 'fs, vs')}${SECOND}`,
      `${reExports('./c.shade.ts', 'fs, vs')}${reExports('./t.shade.ts', 'vt')}`,
      `${reExports('./t.shade.ts', 'vt')}${reExports('./c.shade.ts', 'fs, vs')}`,
    ];
    for (const a of above) {
      const files = (vertex: string): Files => ({
        [FRAG]: HALF,
        [B]: `${HEAD}${vertex}`,
        [T]: `${HEAD}${other}`,
        [C]: BRINGS,
        [A]: `${HEAD}${a}`,
      });
      bothSaySites(files(VS), { [FRAG]: [alone], [C]: [inC], [A]: [inC] }, 2);
      bothSay(files(GIVES_N), { [FRAG]: [alone] });
    }
  });

  it('files that import each other: one error, in the file of the vertex entry, in either order', () => {
    const files = {
      [FRAG]: `${HALF}${GIVES_N.replace('vs(', 'vsx(')}`,
      [B]: `${HEAD}import type { K } from "./c.shade.ts";\n${reExports('./frag.shade.ts')}${VS}`,
      [C]: `${HEAD}${reExports('./frag.shade.ts')}${reExports('./b.shade.ts', 'vs')}export interface K {\n  k: f32;\n}\n`,
    };
    for (const order of [
      [B, C],
      [C, B],
    ]) {
      const service = opened(files);
      for (const name of order)
        expect(editorSays(service, files, name)).toEqual(name === B ? [atResult] : []);
    }
    bothSaySites(files, { [B]: [atResult], [C]: [atResult] }, 1);
  });

  it('a host that gives relative names: one error, in the file below that has both entries', () => {
    const files = {
      'frag.shade.ts': `${HALF}${VS}`,
      'a.shade.ts': `${HEAD}${reExports('./frag.shade.ts', 'fs, vs')}`,
    };
    expect(compilerSays(files, 'frag.shade.ts')).toEqual([alone]);
    expect(compilerSays(files, 'a.shade.ts')).toEqual([alone]);
  });

  it('a host that gives relative names: a clash with an imported entry stands where rooted names put it', () => {
    const inFolder = (folder: string): Files => ({
      [`${folder}frag.shade.ts`]: HALF.replace('n: vec3', 'uv: vec3').replace('v.n', 'v.uv'),
      [`${folder}b.shade.ts`]: `${HEAD}${reExports('./frag.shade.ts')}${VS}`,
    });
    const rooted = compilerSays(inFolder('/p/'), B);
    expect(rooted.map((d) => d.file)).toEqual(['b.shade.ts']);
    expect(compilerSays(inFolder(''), 'b.shade.ts')).toEqual(rooted);
    const said = editorSays(opened(inFolder('')), inFolder(''), 'b.shade.ts');
    expect(said.map((d) => d.message)).toEqual(rooted.map((d) => d.message));
  });

  it('a file that only brings the two entries together: on the vertex entry it names', () => {
    const files = {
      [FRAG]: HALF,
      [B]: `${HEAD}${VS}`,
      [A]: BRINGS,
    };
    const above: Said = { ...atResult, file: 'a.shade.ts', at: 'vs' };
    bothSaySites(files, { [FRAG]: [alone], [A]: [above] }, 2);
  });
});

function bothSaySites(
  files: Files,
  expected: Readonly<Record<string, readonly Said[]>>,
  errors: number,
): void {
  const service = opened(files);
  for (const name of Object.keys(files)) {
    const want = expected[name] ?? [];
    expect(compilerSays(files, name), name).toEqual([...want]);
    expect(editorSays(service, files, name), name).toEqual(
      want.filter((d) => name.endsWith(`/${d.file}`)),
    );
  }
  const ran = check(files);
  expect(ran.status, ran.text).toBe(1);
  expect(ran.text.match(/ - error TS8010/g) ?? [], ran.text).toHaveLength(errors);
}
