// Verifies: Rule 3.9 (docs/language-design.md; traced in reqs/). It also holds Rules 12.4 and

import { describe, it, expect } from 'bun:test';
import {
  Files,
  Said,
  IO,
  A,
  B,
  compilerSays,
  opened,
  editorSays,
  VS,
  FS_IN,
  REFUSES,
  ACCEPTS,
  NO_LOCATION,
} from './program-refusal-location-fixtures.js';
import { check, bothSay } from '../cli/program-refusal-location-fixtures.js';

describe("TypeScript's never error stays where the compiler refused nothing (#1186)", () => {
  const typescriptSays = (files: Files): string[] =>
    opened(files)
      .getDiagnostics(B)
      .filter((d) => d.source === 'typescript')
      .map((d) => `${String(d.code)} ${d.message}`);

  it('a read of another builtin<N> field of the struct that holds the refused one', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface O {
  pos: builtin<"position">;
  cd: builtin<"clip_distances">;
}
`,
      [B]: `"use typeshade";
import { O } from "./io.shade.ts";
@vertex
export function vs(i: builtin<"vertex_index">): O {
  let o: O = { pos: vec4(f32(i), 0., 0., 1.), cd: [0.] };
  let n: never = o.pos;
  return o;
}
`,
    };
    expect(typescriptSays(files)).toEqual(["2322 Type 'vec4' is not assignable to type 'never'."]);
  });

  it('a builtin<N> field with a refusal of another kind', () => {
    const files: Files = {
      [IO]: `"use typeshade";
export interface O {
  m: builtin<"sample_mask", { interpolate: "wrong" }>;
  uv: vec2;
}
export function f(o: O): f32 {
  return 1.;
}
`,
      [B]: `"use typeshade";
import { O } from "./io.shade.ts";
${VS}@fragment
export function fs(o: O): vec4 {
  let n: never = o.m;
  return vec4(o.uv, 0., 1.);
}
`,
    };
    expect(compilerSays(files, IO).map((d) => d.code)).toEqual(['TS8028']);
    const kept = typescriptSays(files);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatch(/^2322 Type .* is not assignable to type 'never'\.$/);
  });
});

describe('an exported struct is checked in the file that declares it (#1186)', () => {
  const USER = `"use typeshade";
import { S } from "./io.shade.ts";
${VS}@fragment
export function fs(v: S): vec4 {
  return vec4(0., 0., 0., 1.);
}
`;
  const CASES: readonly (readonly [string, string, Omit<Said, 'file' | 'related'>])[] = [
    [
      'two fields at one location',
      'a: location<3, vec2>;\n  b: location<3, vec2>;',
      {
        code: 'TS8010',
        message: 'Struct "S" puts "a" and "b" both at location<3, …>; each slot carries one value.',
        at: 'S',
      },
    ],
    [
      'one blend_src of a pair',
      'a: location<3, vec4, { blend_src: 0 }>;',
      {
        code: 'TS8010',
        message:
          'Struct "S" declares { blend_src: 0 } and not { blend_src: 1 }; a dual-source blend mixes two colours, so both sit at the same location<…>.',
        at: 'S',
      },
    ],
    [
      'interpolate on a builtin<N>',
      'pos: builtin<"position", { interpolate: "flat" }>;',
      {
        code: 'TS8010',
        message:
          'The interpolate option belongs on a location<…> field: it says how a VARYING is interpolated, and a builtin<…> carries its own rule.',
        at: 'pos: builtin<"position", { interpolate: "flat" }>;',
      },
    ],
    [
      'invariant off position',
      'ff: builtin<"front_facing", { invariant: true }>;',
      {
        code: 'TS8010',
        message:
          'The invariant option belongs on builtin<"position">: it is WGSL\'s promise that this position is computed the same way in two pipelines, and no other output has that meaning.',
        at: 'ff: builtin<"front_facing", { invariant: true }>;',
      },
    ],
  ];
  for (const [name, fields, said] of CASES) {
    it(`${name}: in the declaring file, once, and the importing program adds none`, () => {
      const io = `"use typeshade";\nexport interface S {\n  ${fields}\n}\n`;
      const own: Said = { ...said, file: 'io.shade.ts', related: [] };
      bothSay({ [IO]: io }, { [IO]: [own] });
      const files: Files = { [IO]: io, [B]: USER };
      expect(compilerSays(files, B).filter((d) => d.message === said.message)).toEqual([own]);
      const service = opened(files);
      expect(editorSays(service, files, IO)).toEqual([own]);
      expect(editorSays(service, files, B).filter((d) => d.message === said.message)).toEqual([]);
      expect(check(files).text.split(said.message)).toHaveLength(2);
      expect(check(files).status).toBe(1);
    });
  }

  it('a written location on a bool (TS8003): in the declaring file, once', () => {
    const io = `"use typeshade";\nexport interface S {\n  on: location<3, bool>;\n}\n`;
    const said = compilerSays({ [IO]: io }, IO);
    expect(said.map((d) => [d.code, d.file, d.at])).toEqual([['TS8003', 'io.shade.ts', 'S']]);
    expect(said[0]!.message).toMatch(/^"S\.on" is at a location and is "bool"; /);
    bothSay({ [IO]: io }, { [IO]: said });
    const files: Files = { [IO]: io, [B]: USER };
    expect(compilerSays(files, B).filter((d) => d.code === 'TS8003')).toEqual(said);
    expect(editorSays(opened(files), files, B).filter((d) => d.code === 'TS8003')).toEqual([]);
  });

  it('a struct exported by an export list, and a type alias: checked the same way', () => {
    const clash = (name: string): Said => ({
      code: 'TS8010',
      message: `Struct "${name}" puts "a" and "b" both at location<3, …>; each slot carries one value.`,
      file: 'io.shade.ts',
      at: name,
      related: [],
    });
    const fields = '  a: location<3, vec2>;\n  b: location<3, vec2>;\n';
    bothSay(
      {
        [IO]: `"use typeshade";\ninterface S {\n${fields}}\ntype T = {\n${fields}};\nexport { S };\nexport type { T as U };\nexport type V = {\n${fields}};\n`,
      },
      { [IO]: [clash('S'), clash('T'), clash('V')] },
    );
  });

  it('the limits: an interface that extends another, and one already refused, add nothing', () => {
    bothSay(
      {
        [IO]: `"use typeshade";\ninterface Base {\n  k: f32;\n}\nexport interface S extends Base {\n  a: location<3, vec2>;\n  b: location<3, vec2>;\n}\n`,
      },
      {},
    );
    const said = compilerSays(
      {
        [IO]: `"use typeshade";\nexport interface S {\n  p: builtin<"positon">;\n  a: location<3, vec2>;\n  b: location<3, vec2>;\n}\n`,
      },
      IO,
    );
    expect(said.map((d) => d.code)).toEqual(['TS8024']);
  });

  it('the valid neighbour, and a struct the file does not export, say nothing', () => {
    bothSay(
      {
        [IO]: `"use typeshade";\nexport interface S {\n  a: location<3, vec2>;\n  b: location<4, vec2>;\n}\n`,
      },
      {},
    );
    bothSay(
      {
        [IO]: `"use typeshade";\ninterface S {\n  a: location<3, vec2>;\n  b: location<3, vec2>;\n}\n`,
      },
      {},
    );
    expect(
      compilerSays(
        { [IO]: `"use typeshade";\nexport interface Config {\n  seed: number;\n}\n` },
        IO,
      ),
    ).toEqual([]);
  });
});

describe('typeshade check reports what the documents report (#1186)', () => {
  it('the folder of a program that refuses an imported field: one error, a non-zero exit', () => {
    const ran = check({ [IO]: FS_IN, [A]: ACCEPTS, [B]: REFUSES('fs') });
    expect(ran.status).toBe(1);
    expect(ran.text).toContain(`b.shade.ts:12:20 - error TS8010: ${NO_LOCATION.message}`);
    expect(ran.text.match(/TS8010/g)).toHaveLength(1);
    expect(ran.text).toContain('Found 1 error in 1 file (3 files checked).');
  });

  it('the same folder without the program that refuses: no problem, a zero exit', () => {
    const ran = check({ [IO]: FS_IN, [A]: ACCEPTS });
    expect(ran.status).toBe(0);
    expect(ran.text).not.toContain('TS8010');
  });
});
