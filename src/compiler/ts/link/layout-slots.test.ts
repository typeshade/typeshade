// Verifies: Rule 6.1 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { reflect } from '../../../core/reflect.js';
import { compile } from '../compile.js';
import { packModule } from '../pack.js';

type Files = Readonly<Record<string, string>>;

const D = '"use typeshade";\n';
const FRAGMENT = '@fragment export function fs(): location<0, vec4>';

const optionsOf = (files: Files) => ({
  fileName: Object.keys(files)[0]!,
  compile: { readDocument: (name: string): string | undefined => files[name] },
});

const slotsOf = (result: ReturnType<typeof compile>): Record<string, string> =>
  Object.fromEntries(result.module.bindings.map((b) => [b.name, `${b.group}:${b.binding}`]));

const compiled = (files: Files): ReturnType<typeof compile> => {
  const [fileName] = Object.keys(files);
  const result = compile(files[fileName!]!, {
    fileName: fileName!,
    readDocument: (name) => files[name],
  });
  expect(result.diagnostics).toEqual([]);
  return result;
};

const taken = (files: Files): Record<string, string> =>
  slotsOf(bothTake(Object.values(files)[0]!, optionsOf(files)).result);

const fragment = (imports: string, body: string, declarations = ''): string =>
  `${D}${imports}\n${declarations}\n${FRAGMENT} {\n${body}\n}\n`;

const from = (names: string, file = 'layout'): string =>
  `import { ${names} } from "./${file}.shade.ts";`;

const LAYOUT = `${D}export interface Camera { matrix: mat4x4; }
export declare const camera: group<1, uniform<Camera>>;
export declare const image: group<1, texture_2d<f32>>;
export declare const imageSampler: group<1, sampler>;
`;

const VERTEX = `${D}${from('camera')}
@vertex export function vs(p: location<0, vec3>): builtin<"position"> {
  return camera.matrix * vec4(p, 1.);
}
`;

const SAMPLED = fragment(
  from('image, imageSampler'),
  '  return textureSample(image, imageSampler, vec2(0.));',
);

describe('two modules that import one layout file (change 0210, issue #2941)', () => {
  it('gives the bindings the slots of the layout file', () => {
    expect(taken({ '/p/vs.shade.ts': VERTEX, '/p/layout.shade.ts': LAYOUT })).toEqual({
      camera: '1:0',
    });
    const fs = bothTake(
      SAMPLED,
      optionsOf({ '/p/fs.shade.ts': SAMPLED, '/p/layout.shade.ts': LAYOUT }),
    );
    expect(slotsOf(fs.result)).toEqual({ image: '1:1', imageSampler: '1:2' });
    expect(fs.result.wgsl).toContain('@group(1) @binding(1) var image: texture_2d<f32>;');
    expect(fs.result.wgsl).toContain('@group(1) @binding(2) var imageSampler: sampler;');
    expect(fs.result.wgsl).not.toContain('camera');
  });

  const FRAME = `${D}export declare const view: group<0, uniform<vec4>>;
export declare const time: group<0, uniform<f32>>;
export declare const noise: group<0, texture_2d<f32>>;
`;
  const MATERIAL = `${D}export declare const tint: group<1, uniform<vec4>>;
export declare const albedo: group<1, texture_2d<f32>>;
export declare const weights: group<1, storage<array<f32>>>;
`;
  const USE: Readonly<Record<string, string>> = {
    view: 'view.x',
    time: 'time',
    noise: 'f32(textureDimensions(noise).x)',
    tint: 'tint.x',
    albedo: 'f32(textureDimensions(albedo).x)',
    weights: 'weights[0]',
  };

  it('agrees for two groups with a file for each, whatever the order of the imports', () => {
    const layouts = { '/p/frame.shade.ts': FRAME, '/p/material.shade.ts': MATERIAL };
    const alone = {
      ...taken({ '/p/frame.shade.ts': FRAME }),
      ...taken({ '/p/material.shade.ts': MATERIAL }),
    };
    expect(alone).toEqual({
      view: '0:0',
      time: '0:1',
      noise: '0:2',
      tint: '1:0',
      albedo: '1:1',
      weights: '1:2',
    });
    for (const [ofFrame, ofMaterial] of [
      ['time, noise', 'albedo, weights'],
      ['noise', 'tint'],
      ['view', 'weights'],
    ]) {
      const reads = `${ofFrame}, ${ofMaterial}`.split(', ');
      const body = `  return vec4(${reads.map((n) => USE[n]!).join(' + ')});`;
      const imports = [from(ofFrame!, 'frame'), from(ofMaterial!, 'material')];
      for (const order of [imports, [...imports].reverse()]) {
        const module = { '/p/m.shade.ts': fragment(order.join('\n'), body), ...layouts };
        expect(taken(module)).toEqual(Object.fromEntries(reads.map((n) => [n, alone[n]!])));
      }
    }
  });
});

const MIXED = `${D}export declare const u: group<1, uniform<vec4>>;
declare const hidden: group<1, uniform<vec4>>;
export function peek(): f32 { return hidden.x; }
export const gain: override<f32> = 1.;
export declare const s: group<1, storage<array<f32>>>;
export declare const t: group<1, texture_2d<f32>>;
export declare const m: group<1, sampler>;
export const c = uniform<vec4>({ group: 1 });
export const w = uniform<vec4>({ group: 1, binding: 9 });
export declare const z: group<1, uniform<f32>>;
`;

const MIXED_USE: Readonly<Record<string, string>> = {
  u: 'u.x',
  peek: 'peek()',
  s: 's[0]',
  t: 'f32(textureDimensions(t).x)',
  m: 'textureSample(t, m, vec2(0.)).x',
  c: 'c.x',
  w: 'w.x',
  z: 'z',
};

const MIXED_ALONE = {
  u: '1:0',
  hidden: '1:1',
  s: '1:2',
  t: '1:3',
  m: '1:4',
  c: '1:5',
  w: '1:9',
  z: '1:10',
};

const reading = (names: readonly string[]): string => {
  const imported = names.includes('m') && !names.includes('t') ? [...names, 't'] : names;
  return fragment(
    from(imported.join(', ')),
    `  return vec4(${names.map((n) => MIXED_USE[n]!).join(' + ')});`,
  );
};

describe('each subset of a layout file takes the slots of that file alone (D2)', () => {
  it('numbers the layout file alone as pinned', () => {
    expect(taken({ '/p/layout.shade.ts': MIXED })).toEqual(MIXED_ALONE);
  });

  it('holds for every non-empty subset of its bindings', () => {
    const names = Object.keys(MIXED_USE);
    const alone: Record<string, string> = MIXED_ALONE;
    for (let mask = 1; mask < 1 << names.length; mask++) {
      const reads = names.filter((_, i) => (mask >> i) & 1);
      const slots = slotsOf(
        compiled({ '/p/m.shade.ts': reading(reads), '/p/layout.shade.ts': MIXED }),
      );
      for (const [name, slot] of Object.entries(slots)) expect(slot).toBe(alone[name]!);
      expect(Object.keys(slots).length).toBeGreaterThan(0);
    }
  }, 60_000);

  it.each(['z', 'peek w', 'm', 'c'])('holds in both halves for %s', (names) => {
    const reads = names.split(' ');
    const slots = taken({ '/p/m.shade.ts': reading(reads), '/p/layout.shade.ts': MIXED });
    const alone: Record<string, string> = MIXED_ALONE;
    for (const [name, slot] of Object.entries(slots)) expect(slot).toBe(alone[name]!);
  });
});

const uniforms = (group: number, ...names: string[]): string =>
  names.map((n) => `export declare const ${n}: group<${group}, uniform<vec4>>;\n`).join('');

const sum = (...names: string[]): string => `  return ${names.map((n) => `${n}`).join(' + ')};`;

describe('what moves a shared group (D3, D4, D5)', () => {
  it('counts the bindings of the entry file first (D3)', () => {
    const fs = fragment(
      from('camera, image, imageSampler'),
      '  return textureSample(image, imageSampler, vec2(0.)) + camera.matrix[0] + tint;',
      'declare const tint: group<1, uniform<vec4>>;',
    );
    expect(taken({ '/p/fs.shade.ts': fs, '/p/layout.shade.ts': LAYOUT })).toEqual({
      tint: '1:0',
      camera: '1:1',
      image: '1:2',
      imageSampler: '1:3',
    });
  });

  const SPLIT: Files = {
    '/p/l1.shade.ts': `${D}${uniforms(1, 'a', 'b')}`,
    '/p/l2.shade.ts': `${D}${uniforms(1, 'c', 'd')}`,
    '/p/both.shade.ts': `${D}export * from "./l1.shade.ts";\nexport * from "./l2.shade.ts";\n`,
  };

  it('keeps no count of a file of which the module holds nothing (D4)', () => {
    const reads = (names: string): Files => ({
      '/p/m.shade.ts': fragment(from(names, 'both'), sum(...names.split(', '))),
      ...SPLIT,
    });
    expect(taken(reads('a, d'))).toEqual({ a: '1:0', d: '1:3' });
    expect(taken(reads('d'))).toEqual({ d: '1:1' });
  });

  it('has the same fault for a layout file that imports another', () => {
    const files = {
      '/p/l1.shade.ts': SPLIT['/p/l1.shade.ts']!,
      '/p/outer.shade.ts': `${D}${from('a', 'l1')}\n${uniforms(1, 'c', 'd')}export function first(): vec4 { return a; }\n`,
    };
    const module = (names: string, body: string): Files => ({
      '/p/m.shade.ts': fragment(from(names, 'outer'), body),
      ...files,
    });
    expect(taken(module('d', sum('d')))).toEqual({ d: '1:1' });
    expect(taken(module('first, d', '  return first() + d;'))).toEqual({ d: '1:1', a: '1:2' });
  });

  it('keeps a split layout equal with "export *" in each stage file', () => {
    const module = (name: string): Files => ({
      '/p/m.shade.ts': fragment(from(name, 'both'), sum(name), 'export * from "./both.shade.ts";'),
      ...SPLIT,
    });
    const all = { a: '1:0', b: '1:1', c: '1:2', d: '1:3' };
    expect(taken(module('a'))).toEqual(all);
    expect(taken(module('d'))).toEqual(all);
  });

  it('counts the files in the order of the imports, also beside the "export *"', () => {
    const imports = `${from('d', 'l2')}\nexport * from "./both.shade.ts";`;
    expect(taken({ '/p/m.shade.ts': fragment(imports, sum('d')), ...SPLIT })).toEqual({
      c: '1:0',
      d: '1:1',
      a: '1:2',
      b: '1:3',
    });
  });

  it('gives no gap for a function of a library that reads no binding (D5)', () => {
    const files = {
      '/p/lib.shade.ts': `${D}${uniforms(0, 'unused')}export function twice(x: f32): f32 { return x * 2.; }\nexport function of(): vec4 { return unused; }\n`,
      '/p/lay.shade.ts': `${D}${uniforms(0, 'k')}`,
    };
    const module = fragment(
      `${from('twice', 'lib')}\n${from('k', 'lay')}`,
      '  return k * twice(1.);',
    );
    expect(taken({ '/p/m.shade.ts': module, ...files })).toEqual({ k: '0:0' });
  });
});

const BEFORE_B = (declaration: string): Files => ({
  '/p/m.shade.ts': fragment(from('b'), sum('b')),
  '/p/layout.shade.ts': `${D}class A { v: f32 = 0.; }
class J { xs: array<array<f32>>; }
class O { v?: f32; }
${declaration}
export declare const b: group<1, uniform<vec4>>;
`,
});

describe('a declaration counts when the counter of the layout file moves (D1, D6)', () => {
  it.each([
    ['declare let', 'declare let x: group<1, uniform<vec4>>;', 1],
    ['an unknown type', 'declare const x: group<1, uniform<Nope>>;', 1],
    ['a type that is not host-shareable', 'declare const x: group<1, uniform<bool>>;', 1],
    ['an access word outside the two', 'declare const x: group<1, storage<vec4, "zzz">>;', 1],
    [
      'a duplicate name',
      'declare const x: group<1, uniform<vec4>>;\ndeclare const x: group<1, uniform<vec4>>;',
      2,
    ],
    ['a call form with access', 'const x = storage<vec4>({ group: 1, access: "read" });', 1],
    ['a written slot', 'const x = uniform<vec4>({ group: 1, binding: 6 });', 7],
    ['a jagged array', 'declare const x: group<1, storage<J>>;', 0],
    ['an optional field', 'declare const x: group<1, uniform<O>>;', 0],
    ['a sampler in uniform<>', 'declare const x: group<1, uniform<sampler>>;', 0],
    ['an unreadable slot', 'const x = uniform<vec4>({ group: 1, binding: 1 + 1 });', 0],
    ['another group', 'declare const x: group<2, uniform<vec4>>;', 0],
  ])('%s', (_, declaration, slot) => {
    expect(taken(BEFORE_B(declaration))).toEqual({ b: `1:${slot}` });
  });

  it('keeps the written slot of a call form that the module holds', () => {
    const layout = `${D}export declare const a: group<1, uniform<vec4>>;
export const w = uniform<vec4>({ group: 1, binding: 4 });
export declare const b: group<1, uniform<vec4>>;
`;
    const module = fragment(from('w, b'), sum('w', 'b'));
    expect(taken({ '/p/m.shade.ts': module, '/p/layout.shade.ts': layout })).toEqual({
      w: '1:4',
      b: '1:5',
    });
  });

  it('counts a binding that shares its statement with an override', () => {
    const layout = `${D}export declare const gain: override<f32>, a: uniform<vec4>;
export declare const b: uniform<vec4>;
`;
    const module = (...names: string[]): Files => ({
      '/p/m.shade.ts': fragment(from(names.join(', ')), sum(...names)),
      '/p/layout.shade.ts': layout,
    });
    expect(taken({ '/p/layout.shade.ts': layout })).toEqual({ a: '0:0', b: '0:1' });
    expect(taken(module('b'))).toEqual({ b: '0:1' });
    expect(taken(module('b', 'a'))).toEqual({ a: '0:0', b: '0:1' });
  });

  it('counts in group 0 too', () => {
    const module = fragment(from('b'), sum('b'));
    const layout = `${D}${uniforms(0, 'a', 'b')}`;
    expect(taken({ '/p/m.shade.ts': module, '/p/layout.shade.ts': layout })).toEqual({ b: '0:1' });
  });

  it('names the edit of a division beside a counted written slot', () => {
    const layout = `${D}export const x = uniform<vec4>({ group: 1, binding: 5 });
export declare const b: group<1, uniform<vec4>>;
export const y = uniform<vec4>({ group: 1, binding: 0 });
`;
    const module = `${D}${from('b, y')}
export function h(ii: i32): i32 {
  let a = ii;
  a = a / 2;
  return a;
}
export function g(): vec4 { return b + y; }
`;
    bothRefuse(
      module,
      'TS8003',
      '"a" is an integer by inference, and no operand of "a / 2" has a declared type, so the "/" does not say which division it is. Write "i32(a) / 2" for the integer division.',
      optionsOf({ '/p/m.shade.ts': module, '/p/layout.shade.ts': layout }),
    );
  });

  it('lets a written slot collide with a counted binding, as "export *" does', () => {
    const lib = `${D}${uniforms(1, 'a', 'a2', 'b')}export const x = uniform<vec4>({ group: 1, binding: 3 });\n`;
    const module = fragment(
      from('b, x', 'lib'),
      sum('e', 'b', 'x'),
      'declare const e: group<1, uniform<vec4>>;',
    );
    const files = { '/p/m.shade.ts': module, '/p/lib.shade.ts': lib };
    bothRefuse(
      module,
      'TS8099',
      '@binding(3) in group 1 is used by "b" and "x".',
      optionsOf(files),
    );
  });
});

describe('names that resolve after linking', () => {
  it('counts an unread declaration with an imported name and an imported size', () => {
    const files = {
      '/p/types.shade.ts': `${D}export class Light { p: vec4; }\nexport const COUNT = 4;\n`,
      '/p/layout.shade.ts': `${D}import * as t from "./types.shade.ts";
import { Light as Lamp, COUNT } from "./types.shade.ts";
export declare const one: group<1, uniform<Lamp>>;
export declare const two: group<1, uniform<t.Light>>;
export declare const many: group<1, storage<array<Lamp, COUNT>>>;
export declare const last: group<1, uniform<vec4>>;
`,
    };
    const module = fragment(from('last'), sum('last'));
    expect(taken({ '/p/m.shade.ts': module, ...files })).toEqual({ last: '1:3' });
  });

  it('counts beside a whole object of a plain file, read and unread', () => {
    const files = {
      '/p/layout.shade.ts': `${D}import { COUNT, PLANE } from "./plain";
export interface Field { at: u32; bits: u32; }
export function get(word: u32, f: Field): u32 { return (word >> f.at) & ((u32(1) << f.bits) - u32(1)); }
export declare const sizes: group<1, uniform<array<vec4u, COUNT>>>;
export declare const words: group<1, storage<array<u32>>>;
export declare const more: group<1, uniform<vec4u>>;
export function layer(): u32 { return get(words[0], PLANE.layer); }
export function other(): u32 { return get(more.x, PLANE.other); }
`,
      '/p/plain.ts': `export const COUNT = 3;
export const PLANE = {
  layer: { at: 13, bits: 11 },
  other: { at: 2, bits: 4 },
};
`,
    };
    const entry = (body: string): Files => ({
      '/p/m.shade.ts': fragment(
        `${from('get, layer')}\nimport { PLANE } from "./plain";`,
        `  return vec4(${body});`,
      ),
      ...files,
    });
    expect(taken(files)).toEqual({ sizes: '1:0', words: '1:1', more: '1:2' });
    expect(taken(entry('f32(layer())'))).toEqual({ words: '1:1' });
    expect(taken(entry('f32(layer() + get(7, PLANE.other))'))).toEqual({ words: '1:1' });
  });

  it('counts an unread declaration whose name the entry file uses', () => {
    const module = fragment(
      from('camera, imageSampler'),
      '  return camera.matrix[0] + image + f32(textureDimensions(t).x) * vec4(0.) + textureSample(t, imageSampler, vec2(0.));',
      'declare const image: group<2, uniform<vec4>>;\ndeclare const t: group<2, texture_2d<f32>>;',
    );
    expect(taken({ '/p/m.shade.ts': module, '/p/layout.shade.ts': LAYOUT })).toEqual({
      image: '2:0',
      t: '2:1',
      camera: '1:0',
      imageSampler: '1:2',
    });
  });

  it('counts a layout file once when two paths reach it', () => {
    const files = {
      '/p/layout.shade.ts': `${D}${uniforms(1, 'a', 'b', 'c')}`,
      '/p/again.shade.ts': `${D}export * from "./layout.shade.ts";\n`,
    };
    const module = fragment(`${from('b', 'again')}\n${from('c')}`, sum('b', 'c'));
    expect(taken({ '/p/m.shade.ts': module, ...files })).toEqual({ b: '1:1', c: '1:2' });
  });

  it('numbers a package beside a relative file, also a package reached by two paths', () => {
    const manifest = JSON.stringify({
      name: 'lay',
      version: '1.0.0',
      exports: { '.': { typeshade: './i.shade.ts' } },
    });
    const layout = `${D}${uniforms(1, 'p', 'q')}`;
    const files = {
      '/p/m.shade.ts': fragment(
        `import { q } from "lay";\n${from('viaSub', 'sub/use')}\n${from('s', 'near')}`,
        '  return q + viaSub() + s;',
      ),
      '/p/near.shade.ts': `${D}${uniforms(1, 'r', 's')}`,
      '/p/sub/use.shade.ts': `${D}import { q } from "lay";\nexport function viaSub(): vec4 { return q; }\n`,
      '/p/node_modules/lay/package.json': manifest,
      '/p/node_modules/lay/i.shade.ts': layout,
      '/p/sub/node_modules/lay/package.json': manifest,
      '/p/sub/node_modules/lay/i.shade.ts': layout,
    };
    expect(taken(files)).toEqual({ q: '1:1', s: '1:3' });
  });
});

describe('the bindings the compiler makes stand after the highest held slot (D7)', () => {
  const layout = `${D}${uniforms(0, 'a', 'b', 'c')}`;

  it('places the console buffer of compile()', () => {
    const module = `${D}${from('b')}\n@compute([1]) export function main() { console.log("b", b.x); }\n`;
    const files = { '/p/m.shade.ts': module, '/p/layout.shade.ts': layout };
    const halves = bothTake(module, {
      fileName: '/p/m.shade.ts',
      compile: { readDocument: (f) => files[f as keyof typeof files], console: 'gpu' },
    });
    expect(halves.result.wgsl).toContain('@group(0) @binding(1) var<uniform> b');
    expect(halves.result.wgsl).toContain('@group(0) @binding(2) var<storage, read_write> _console');
  });

  it('places the f64 guard', () => {
    const module = fragment(from('b'), '  const x: f64 = f64(b.x);\n  return vec4(f32(x * x));');
    const result = bothTake(
      module,
      optionsOf({ '/p/m.shade.ts': module, '/p/layout.shade.ts': layout }),
    ).result;
    expect(result.wgsl).toContain('@group(0) @binding(1) var<uniform> b');
    expect(result.wgsl).toContain('@group(0) @binding(2) var _fp64');
  });

  it('places the record of a run-time error', () => {
    const module = `${D}${from('b')}
declare const out: group<1, storage<array<f32>, "read_write">>;
function down(n: i32): i32 { return n <= 0 ? 0 : down(n - 1) + 1; }
@compute([1]) export function main() { out[0] = f32(down(i32(b.x))); }
`;
    const { wgsl } = bothTake(
      module,
      optionsOf({ '/p/m.shade.ts': module, '/p/layout.shade.ts': layout }),
    ).result;
    expect(wgsl).toContain('@group(0) @binding(1) var<uniform> b');
    expect(wgsl).toContain('@group(0) @binding(2) var<storage, read_write> _err');
  });
});

describe('a gap in the targets, in reflect() and in the manifest', () => {
  const module = { '/p/fs.shade.ts': SAMPLED, '/p/layout.shade.ts': LAYOUT };

  it('reports the slots of the WGSL', () => {
    const result = bothTake(SAMPLED, optionsOf(module)).result;
    const want = ['image 1:1', 'imageSampler 1:2'];
    const reflected = reflect(result.module).bindGroups.flatMap((g) =>
      g.entries.map((e) => `${e.name} ${g.group}:${e.binding}`),
    );
    expect(reflected).toEqual(want);
    const packed = packModule(result.module).bindings;
    expect(packed.map((b) => `${b.name} ${b.group}:${b.binding}`)).toEqual(want);
  });

  it('writes the GLSL of a layout file that holds the read bindings alone', () => {
    const only = `${D}export declare const image: group<1, texture_2d<f32>>;
export declare const imageSampler: group<1, sampler>;
`;
    const dense = compiled({ '/p/fs.shade.ts': SAMPLED, '/p/layout.shade.ts': only });
    const gap = compiled(module);
    expect(slotsOf(dense)).toEqual({ image: '1:0', imageSampler: '1:1' });
    expect(gap.glsl?.fragment).toContain('sampler2D image');
    expect(gap.glsl).toEqual(dense.glsl!);
  });
});

describe('TS8023 of a binding names the two remedies (D8)', () => {
  it('refuses two stage files that each declare it, at the second file', () => {
    const stage = (name: string): string =>
      `${D}declare const camera: uniform<vec4>;\nexport function ${name}(): vec4 { return camera; }\n`;
    const main = `${D}export { a } from "./vs.shade.ts";\nexport { b } from "./fs.shade.ts";\n`;
    const files = {
      '/p/main.shade.ts': main,
      '/p/vs.shade.ts': stage('a'),
      '/p/fs.shade.ts': stage('b'),
    };
    const halves = bothHalves(main, optionsOf(files));
    expect(halves.compiler).toEqual([
      'typeshade TS8023: Binding "camera" is declared in both "/p/vs.shade.ts" and "/p/fs.shade.ts". A program is one module, and the host knows a binding by its name. To share it, declare it in one file and import it in the other; for two resources, rename one.',
    ]);
    expect(halves.editor).toEqual([]);
  });
});

describe('a host global in a layout file (change 0209, Rule 6.12)', () => {
  it('takes no slot, so the bindings around it keep the places of the file alone', () => {
    const layout = `${D}export declare const first: uniform<vec4>;
export declare const u_gain: extern<f32>;
export declare const second: uniform<vec4>;
`;
    const files = {
      'a.shade.ts': fragment(from('second, u_gain'), '  return second * u_gain;'),
      'layout.shade.ts': layout,
    };
    expect(taken(files)).toEqual({ second: '0:1' });
  });
});
