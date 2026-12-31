// Verifies: Rule 12.7, Rule 6.2 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { SHADE_DTS, STORAGE_BUFFER_ACCESS } from './ambient.js';
import { ambientService } from './ambient-fixtures.js';
import { bothHalves, bothTake } from '../testing/both-halves.js';

describe('a storage array is writable in the editor, as it is in the compiler', () => {
  const kernel = (body: string): string =>
    '"use typeshade"\n' +
    'declare const out: storage<array<f32>, "read_write">\n' +
    '@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {\n' +
    `  ${body}\n` +
    '}\n';

  it('out[gid.x] = value reports no TS2542, and nothing else either', () => {
    const service = ambientService();
    service.openDocument('a.ts', kernel('out[gid.x] = 1.'));
    const diagnostics = service.getDiagnostics('a.ts');
    expect(diagnostics.filter((d) => d.source === 'typescript' && d.code === 2542)).toEqual([]);
    expect(diagnostics.map((d) => `${d.source} ${d.code}: ${d.message}`)).toEqual([]);
  });

  it('keeps length read-only, so the change reaches the index signature only', () => {
    const service = ambientService();
    service.openDocument('a.ts', kernel('out.length = 2'));
    const diagnostics = service.getDiagnostics('a.ts');
    expect(diagnostics.some((d) => d.source === 'typescript' && d.code === 2540)).toBe(true);
  });
});

describe("a storage binding's access mode reaches the editor", () => {
  const program = (head: string, body: string): string =>
    `"use typeshade"
interface Item { p: vec2; q: f32 }
interface Bundle { w: array<f32, 4>; n: f32 }
${head}
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  ${body}
}
`;

  const typescriptDiagnostics = (head: string, body: string): string[] => {
    const service = ambientService();
    service.openDocument('a.ts', program(head, body));
    return service
      .getDiagnostics('a.ts')
      .filter((d) => d.source === 'typescript')
      .map((d) => `${d.code}: ${d.message}`);
  };

  const READ = 'declare const src: storage<array<f32>, "read">';
  const WRITE = 'declare const dst: storage<array<f32>, "read_write">';

  it('src[0] = 1. on a read binding reports TS2542', () => {
    const got = typescriptDiagnostics(READ, 'src[0] = 1.');
    expect(
      got.some((d) => d.startsWith('2542: ')),
      got.join('; '),
    ).toBe(true);
  });

  it('src[gid.x] += 1. on a read binding reports TS2542 too', () => {
    const got = typescriptDiagnostics(READ, 'src[gid.x] += 1.');
    expect(
      got.some((d) => d.startsWith('2542: ')),
      got.join('; '),
    ).toBe(true);
  });

  it('dst[0] = 1. on a storage<T, "read_write"> binding reports nothing', () => {
    expect(typescriptDiagnostics(WRITE, 'dst[0] = 1.')).toEqual([]);
  });

  it('a read binding still READS clean, which is what the view must not cost', () => {
    expect(
      typescriptDiagnostics(
        `${READ}
${WRITE}`,
        'dst[gid.x] = src[gid.x] + f32(src.length)',
      ),
    ).toEqual([]);
  });

  it('a field write through a uniform binding reports TS2540', () => {
    const got = typescriptDiagnostics('declare const u: uniform<Item>', 'u.q = 1.');
    expect(
      got.some((d) => d.startsWith('2540: ')),
      got.join('; '),
    ).toBe(true);
  });

  it('keeps length read-only on both modes', () => {
    for (const [head, name] of [
      [READ, 'src'],
      [WRITE, 'dst'],
    ] as const) {
      const got = typescriptDiagnostics(head, `${name}.length = 2`);
      expect(
        got.some((d) => d.startsWith('2540: ')),
        `${head} => ${got.join('; ')}`,
      ).toBe(true);
    }
  });

  it('keeps the view deep: b.w[0] = 1. and xs[0].q = 1. on a read binding both report', () => {
    const bundle = typescriptDiagnostics('declare const b: storage<Bundle, "read">', 'b.w[0] = 1.');
    expect(
      bundle.some((d) => d.startsWith('2542: ')),
      bundle.join('; '),
    ).toBe(true);
    const items = typescriptDiagnostics('declare const x: storage<Item[], "read">', 'x[0].q = 1.');
    expect(
      items.some((d) => d.startsWith('2540: ')),
      items.join('; '),
    ).toBe(true);
  });

  it('a read_write binding is writable all the way down as well', () => {
    expect(
      typescriptDiagnostics('declare const b: storage<Bundle, "read_write">', 'b.w[0] = 1.'),
    ).toEqual([]);
    expect(
      typescriptDiagnostics('declare const xs: storage<array<Item>, "read_write">', 'xs[0].q = 1.'),
    ).toEqual([]);
  });

  it('passes the brand through, so a read view is still assignable to its own type', () => {
    expect(
      typescriptDiagnostics(
        `declare const xs: storage<array<Item>>
${WRITE}`,
        `const it: Item = xs[0]
  dst[gid.x] = length(it.p) + it.q`,
      ),
    ).toEqual([]);
  });

  it('refuses an access word outside the two with TS2344', () => {
    const got = typescriptDiagnostics(
      'declare const bad: storage<array<f32>, "write">',
      'bad[0] = 1.',
    );
    expect(
      got.some((d) => d.startsWith('2344: ')),
      got.join('; '),
    ).toBe(true);
  });

  it('refuses a second type argument on a uniform with TS2314', () => {
    const got = typescriptDiagnostics('declare const cam: uniform<Item, "read">', 'cam.q');
    expect(
      got.some((d) => d.startsWith('2314: ')),
      got.join('; '),
    ).toBe(true);
  });

  it('keeps a class-typed read binding callable, and its fields read-only', () => {
    const head = `class Camera {
  view: vec4 = vec4(0.)
  fov: f32 = 1.
  scaled(k: f32): f32 { return this.fov * k }
}
declare const cam: storage<Camera, "read">
${WRITE}`;
    expect(typescriptDiagnostics(head, 'dst[gid.x] = cam.scaled(2.)')).toEqual([]);
    const write = typescriptDiagnostics(head, 'cam.fov = 1.');
    expect(
      write.some((d) => d.startsWith('2540: ')),
      write.join('; '),
    ).toBe(true);
  });

  it('leaves a local array alone', () => {
    expect(
      typescriptDiagnostics(
        WRITE,
        `const xs: array<f32, 3> = array<f32, 3>(1., 2., 3.)
  xs[0] = 4.
  dst[gid.x] = xs[0]`,
      ),
    ).toEqual([]);
  });
});

describe('the two access words are one list', () => {
  const binding = (access: string): string =>
    `"use typeshade"
declare const dst: storage<array<f32>, ${access}>
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  dst[gid.x] = 1.
}
`;

  const diagnosticsOf = (source: string): string[] => {
    const service = ambientService();
    service.openDocument('access.ts', source);
    return service
      .getDiagnostics('access.ts')
      .filter((d) => d.source === 'typescript')
      .map((d) => `${d.code}: ${d.message}`);
  };

  it("generates the library's union from the compiler's array", () => {
    expect(SHADE_DTS).toContain(
      `type StorageBufferAccess = ${STORAGE_BUFFER_ACCESS.map((w) => `'${w}'`).join(' | ')}`,
    );
  });

  it('accepts every word in the array', () => {
    for (const word of STORAGE_BUFFER_ACCESS) {
      const got = diagnosticsOf(binding(`"${word}"`));
      expect(
        got.filter((d) => d.startsWith('2344: ')),
        `${word} => ${got.join('; ')}`,
      ).toEqual([]);
    }
  });

  it('refuses a word outside it, against the union by name', () => {
    const got = diagnosticsOf(binding('"write_only"'));
    expect(
      got.some((d) => d.startsWith('2344: ')),
      got.join('; '),
    ).toBe(true);
    expect(got.join('; ')).toContain("'StorageBufferAccess'");
  });
});

const VERTEX_ENTRY = `@vertex
export function main(id: builtin<"vertex_index">): vec4 {
  return vec4(place(frame), f32(id), 0, 1);
}`;

const HIDDEN_MEMBERS: Readonly<Record<string, string>> = {
  'a private parameter property': `class Point {
  constructor(private readonly parts: vec4) {}
  get x(): f32 { return this.parts.x; }
}`,
  'a private field': `class Point {
  private parts: vec4 = vec4(0.);
  get x(): f32 { return this.parts.x; }
}`,
  'a private getter': `class Point {
  parts: vec4 = vec4(0.);
  private get first(): f32 { return this.parts.x; }
  get x(): f32 { return this.first; }
}`,
  'a private method': `class Point {
  parts: vec4 = vec4(0.);
  private first(): f32 { return this.parts.x; }
  get x(): f32 { return this.first(); }
}`,
  'a protected field': `class Point {
  protected parts: vec4 = vec4(0.);
  get x(): f32 { return this.parts.x; }
}`,
  'a private name': `class Point {
  #parts: vec4 = vec4(0.);
  get x(): f32 { return this.#parts.x; }
}`,
  'a private field of the base': `class Base {
  private parts: vec4 = vec4(0.);
  get x(): f32 { return this.parts.x; }
}
class Point extends Base { y: f32 = 0.; }`,
};

const POINT = HIDDEN_MEMBERS['a private field']!;

describe('the read view of a class with a member that keyof leaves out is that class (#3564)', () => {
  for (const [kind, point] of Object.entries(HIDDEN_MEMBERS)) {
    it(`goes where the class is expected: ${kind}`, () => {
      bothTake(`"use typeshade";
${point}
class Frame { origin!: Point; scale!: f32; }
declare const frame: uniform<Frame>;
function place(f: Frame): f32 { return f.origin.x * f.scale; }
${VERTEX_ENTRY}
`);
    });
  }

  it('goes there from the top of a binding, from a nested field and from an element', () => {
    bothTake(`"use typeshade";
${POINT}
class Frame { points!: array<Point, 2>; origin!: Point; }
declare const one: uniform<Point>;
declare const frame: uniform<Frame>;
declare const list: storage<Point[], "read">;
declare const out: storage<f32[]>;
function x(p: Point): f32 { return p.x; }
function both(ps: array<Point, 2>): f32 { return x(ps[0]) + x(ps[1]); }
@compute([64])
export function main(gid: builtin<"global_invocation_id">) {
  out[gid.x] = x(one) + x(frame.origin) + both(frame.points) + x(frame.points[1]) + x(list[gid.x]);
}
`);
  });

  it('goes there in each form of a binding, for a generic class and beside a public class', () => {
    bothTake(`"use typeshade";
class Box<T> {
  constructor(private value: T) {}
  get(): T { return this.value; }
}
class Open { n!: f32; }
class Frame { box!: Box<vec4>; open!: Open; }
const called = uniform<Frame>();
declare const grouped: group<1, uniform<Frame>>;
declare const out: storage<f32[]>;
function sum(f: Frame): f32 { return f.box.get().x + f.open.n; }
function whole(): Frame { return called; }
@compute([64])
export function main(gid: builtin<"global_invocation_id">) {
  const box: Box<vec4> = grouped.box;
  out[gid.x] = sum(called) + sum(grouped) + sum(whole()) + box.get().y;
}
`);
  });

  it('goes there where the class comes from a file that is not open', () => {
    const lib = `"use typeshade";
export class Point {
  constructor(private k: f32) {}
  get x() { return this.k; }
}
`;
    bothTake(
      `"use typeshade";
import { Point } from "./lib.shade";
class Frame { origin!: Point; }
declare const frame: uniform<Frame>;
function x(p: Point): f32 { return p.x; }
@fragment
export function main(): vec4 { return vec4(x(frame.origin)); }
`,
      {
        compile: {
          readDocument: (file: string) => (file === 'lib.shade.ts' ? lib : undefined),
        },
      },
    );
  });

  it('takes the methods of an array of the class in a binding', () => {
    bothTake(`"use typeshade";
${POINT}
class Frame { points!: array<Point, 2>; }
declare const frame: uniform<Frame>;
function x(p: Point): f32 { return p.x; }
@fragment
export function main(): vec4 {
  const total = frame.points.reduce((s: f32, p: Point) => s + p.x, 0.);
  return vec4(total, frame.points.map((p) => x(p))[0], 0., 1.);
}
`);
  });

  it('takes a getter with no result type that reads the binding of its own class', () => {
    for (const field of ['', 'private seed!: f32;'])
      for (const [result, use] of [
        ['frame.scale', 'frame.read'],
        ['frame.scale > 1.', 'select(0., 1., frame.read)'],
        ['frame.list', 'frame.read[0].x'],
        ['frame.origin', 'x(frame.read)'],
      ])
        bothTake(`"use typeshade";
${POINT}
class Frame {
  ${field}
  scale!: f32;
  list!: array<vec4, 2>;
  origin!: Point;
  get read() { return ${result!}; }
}
declare const frame: uniform<Frame>;
function x(p: Point): f32 { return p.x; }
@fragment
export function main(): vec4 { return vec4(${use!}); }
`);
  });

  const program = (write: string): string => `"use typeshade";
class Point {
  constructor(private k: f32) {}
  n!: f32;
  v!: vec4;
  w!: array<vec4, 4>;
  get x(): f32 { return this.k; }
}
class Frame { origin!: Point; points!: array<Point, 2>; scale!: f32; }
declare const frame: uniform<Frame>;
declare const other: storage<Frame, "read">;
declare const out: storage<f32[]>;
@compute([64])
export function main(gid: builtin<"global_invocation_id">) {
  ${write}
  out[gid.x] = frame.origin.x + other.origin.x;
}
`;

  const writing = (write: string) => bothHalves(program(write));

  it('takes the program of the writes below without a write', () => {
    bothTake(program(''));
  });

  const codes = (lines: readonly string[]): string[] => lines.map((l) => l.split(':')[0]!);

  for (const write of [
    'frame.origin.n = 1.;',
    'frame.origin.n += 1.;',
    'frame.origin.n++;',
    'frame.origin.v.x = 1.;',
    'frame.origin.v.xy = vec2(1.);',
    'frame.origin.w[0].x = 1.;',
    'frame.origin.w[gid.x] = vec4(1.);',
    'frame.points[0].n = 1.;',
    'frame.points[gid.x].v.y = 1.;',
    '[frame.origin.n] = [1.];',
    'other.origin.n = 1.;',
    'other.points[1].w[2].y = 1.;',
  ]) {
    it(`still refuses the write ${write}`, () => {
      const halves = writing(write);
      expect(codes(halves.compiler)).toEqual(['typeshade TS8005']);
      expect(halves.editor).toEqual(halves.compiler);
    });
  }

  it.each([
    ['frame.scale = 1.;', 2540],
    ['frame.origin = other.origin;', 2540],
    ['frame.points[0] = other.origin;', 2542],
  ])('keeps the fields that hold such a class read-only: %s', (write, code) => {
    expect(codes(writing(write).compiler)).toEqual(['typeshade TS8005']);
    const service = ambientService();
    service.openDocument('a.ts', program(write));
    const typescript = service.getDiagnostics('a.ts').filter((d) => d.source === 'typescript');
    expect(typescript.map((d) => d.code)).toEqual([code]);
  });
});
