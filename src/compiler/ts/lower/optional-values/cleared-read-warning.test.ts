// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';
import { compile } from '../../compile.js';
import { createTypeshadeLanguageService } from '../../../../language-service/service.js';

const DECLARED = `class V { x: f32 = 1.; add(d: f32): void { this.x = this.x + d; } }
class W {
  p: f32 | undefined = 1.; q: f32 | undefined = 1.; n: f32 | null = 1.; i: i32 | undefined = 1;
  b: bool | undefined = true; d: vec2 | undefined = vec2(1.); v: V | undefined = new V();
  a: array<f32, 2> | undefined = [1., 2.]; s: f32 = 1.; z: V | null = new V();
  get g(): f32 { this.p = undefined; return 1.; }
}
class Q { k: f32 = 1.; }
class Z {
  p: f32 | undefined = 1.;
  constructor() { this.reset(); }
  reset(): void { this.p = undefined; }
}
function rd(o: f32 | undefined): f32 { return o ?? 5.; }
function pl(o: f32): f32 { return o + 1.; }
`;
const START = `  const w = new W(); let k: f32 | undefined = 2.; let j: f32 | undefined = 2.; let n = 0.;
  w.p = 2.; w.q = 2.; w.n = 2.; w.i = 2; w.b = true; w.d = vec2(2.); w.v = new V(); w.a = [1., 2.]; w.z = new V();
  const cl = (): f32 => {
    k = undefined; w.p = undefined; w.q = undefined; w.n = null; w.i = undefined; w.b = undefined;
    w.d = undefined; w.v = undefined; w.a = undefined; w.z = null; return 1.;
  };
  const dl = (): void => { k = undefined; };
  const set = (x: f32): void => { k = x; w.p = x; };
`;
const program = (body: string): string =>
  `"use typeshade";\n${DECLARED}export function t(): f32 {\n${START}  ${body}\n}\n`;

interface Said {
  readonly at: string;
  readonly message: string;
}

function warningsOf(source: string): readonly Said[] {
  const { result, editor, editorWarnings } = bothHalves(source);
  const said = result.diagnostics.map((d) => {
    expect([d.category, d.code]).toEqual(['warning', 'TS8083']);
    return { at: source.slice(d.start, d.start + d.length), message: d.message };
  });
  expect(editor).toEqual(said.map((s) => `typeshade TS8083: ${s.message}`));
  expect(editorWarnings).toEqual(editor);
  const service = createTypeshadeLanguageService({});
  service.openDocument('a.shade.ts', source);
  expect(
    service.getDiagnostics('a.shade.ts').map((d) => [d.range.start.line, d.range.start.character]),
  ).toEqual(result.diagnostics.map((d) => [d.line - 1, d.character - 1]));
  return said;
}

const text = (
  name: string,
  type = 'an f32',
  value: string | undefined = `(${name} ?? 0.)`,
  cause = 'The call of "cl"',
  absent = 'undefined',
): Said => ({
  at: name,
  message:
    `${cause} may have cleared the value that "${name}" holds, and this read takes it as ${type} with no test. ` +
    `Test it before this read, "if (${name} !== ${absent})"` +
    (value === undefined ? '.' : `, or give the absent case a value, "${value}".`),
});
const onlyTest = (name: string, type = 'an f32'): Said => ({
  at: name,
  message: text(name, type).message.replace(/, or give.*$/, '.'),
});
const throughChain = (name: string, chain: string): Said => ({
  at: name,
  message:
    `The call of "cl" may have cleared the value that "${name}" holds, and this read takes "${chain}" as an f32 with no test. ` +
    `Test it before this read, "if (${name} != null)".`,
});
const copied = (name: string, value = ''): Said => ({
  at: name,
  message:
    `"${name}" copies a value that the call of "cl" may have cleared, and this read takes it as an f32 with no test. ` +
    `Test it before this read, "if (${name} !== undefined)"${value}.`,
});

describe('TS8083 at a read that takes the value alone', () => {
  const WARNED: readonly (readonly [string, readonly Said[]])[] = [
    ['cl(); return k + 1.;', [text('k')]],
    ['cl(); return (k as f32) + 1.;', [text('k')]],
    ['cl(); return k;', [text('k')]],
    ['cl(); return -w.p;', [text('w.p')]],
    ['cl(); return pl(k);', [text('k')]],
    ['cl(); return max(k, 1.);', [text('k')]],
    ['cl(); w.s = k; return w.s;', [text('k')]],
    ['cl(); const h = k; return h + 1.;', [text('k')]],
    ['cl(); return (k ?? w.p) + 1.;', [text('w.p')]],
    ['cl(); for (let i = 0.; i < k; i++) { n += 1.; } return n;', [text('k')]],
    ['cl(); n += k; return n;', [text('k')]],
    ['cl(); return f32(w.i);', [text('w.i', 'an i32', '(w.i ?? 0)')]],
    ['cl(); return w.b ? 1. : 2.;', [text('w.b', 'a bool', '(w.b ?? false)')]],
    ['cl(); return w.d.x;', [text('w.d', 'a vec2', '(w.d ?? vec2())')]],
    ['cl(); return w.n + 1.;', [text('w.n', 'an f32', '(w.n ?? 0.)', undefined, 'null')]],
    ['cl(); return w.a[1];', [text('w.a', 'an array<f32, 2>', '(w.a ?? array<f32, 2>())')]],
    ['cl(); return w.v.x;', [onlyTest('w.v', 'a V')]],
    ['cl(); w.v.x = 3.; return 1.;', [onlyTest('w.v', 'a V')]],
    ['cl(); w.v.add(1.); return 1.;', [onlyTest('w.v', 'a V')]],
    ['cl(); w.d.x = 3.; return 1.;', [onlyTest('w.d', 'a vec2')]],
    ['cl(); w.d.x++; return 1.;', [onlyTest('w.d', 'a vec2')]],
    [
      'cl(); const h = k; n = h ?? 1.; const g = (): f32 => h + 1.; return g();',
      [copied('h', ', or give the absent case a value, "(h ?? 0.)"')],
    ],
    ['return pl(cl()) + k;', [text('k')]],
    ['for (let i = 0; i < 2; i++) { n += k; cl(); } return n;', [text('k')]],
    ['if (k !== undefined && cl() > 0.) { return k; } return 1.;', [text('k')]],
  ];
  for (const [body, said] of WARNED)
    it(body, () => {
      expect(warningsOf(program(body))).toEqual(said);
    });

  it('gives the line of a text that is too long', () => {
    const long = 'aNameThatIsLongerThanFortyCharactersInTheText';
    const at = (name: string): string =>
      warningsOf(
        program(`const ${name} = (): void => { k = undefined; }; ${name}(); return k + 1.;`),
      )[0]!.message.split(' may ')[0]!;
    expect(at(long)).toMatch(/^The call on line [0-9]+$/);
    expect(at(long.slice(0, 41))).toMatch(/^The call on line [0-9]+$/);
    expect(at(long.slice(0, 40))).toBe(`The call of "${long.slice(0, 40)}"`);
  });

  it('names what cleared the value', () => {
    const cause = (body: string): string =>
      warningsOf(program(body))[0]!.message.split(' may ')[0]!;
    expect(cause('const z = new Z(); return w.p + (z.p ?? 1.);')).toBe('The constructor of "Z"');
    expect(cause('const x = w.g; return w.p + x;')).toBe('The accessor "g"');
    expect(cause('const o = new W(); o.p = undefined; return w.p + 1.;')).toBe(
      'The write "o.p = undefined"',
    );
    expect(
      cause(
        'const o = new W(); const m = 3.; o.p = n > 1. ? undefined : m + 1000. * 2000.; return w.p;',
      ),
    ).toBe('The write on line 26');
  });
});

describe('TS8083 at a copy and at an equality, with the test alone', () => {
  for (const [body, said] of [
    ['cl(); const h = k; return rd(h);', [copied('h')]],
    ['cl(); const h = k; const s: f32 | undefined = h; return s ?? 5.;', [copied('h')]],
    ['cl(); const h = k; const z = new W(); z.p = h; return z.p ?? 5.;', [copied('h')]],
    ['cl(); const h = k; const g = h; return rd(g);', [copied('g')]],
    [
      'cl(); const h = k; return (h ?? 5.) + h;',
      [copied('h', ', or give the absent case a value, "(h ?? 0.)"')],
    ],
    ['cl(); const [a] = [w.p]; return a ?? 5.;', [onlyTest('w.p')]],
    ['cl(); return w.p === n ? 1. : 2.;', [onlyTest('w.p')]],
    ['cl(); return n !== w.p ? 1. : 2.;', [onlyTest('w.p')]],
    ['cl(); return w.v?.x === n ? 1. : 2.;', [throughChain('w.v', 'w.v?.x')]],
    ['cl(); return w.z?.x === n ? 1. : 2.;', [throughChain('w.z', 'w.z?.x')]],
    ['cl(); return (w.z as V)?.x === n ? 1. : 2.;', [throughChain('w.z', '(w.z as V)?.x')]],
    ['cl(); const h = k; const g = w.p; return (h ?? g) === n ? 1. : 2.;', [copied('h')]],
    ['cl(); return (n > 1. ? w.v : new V())?.x ?? 5.;', [onlyTest('w.v', 'a V')]],
    ['cl(); const h = k; return h === n ? 1. : 2.;', [copied('h')]],
    ['cl(); const h = k; return n !== h ? 1. : 2.;', [copied('h')]],
    ['cl(); const h = k; return h === rd(0.) ? 1. : 2.;', [copied('h')]],
    ['cl(); const h = k; const g = w.p; return h === g ? 1. : 2.;', [copied('h'), copied('g')]],
    ['cl(); return (n > 1. ? 1. : k) === n ? 1. : 2.;', [onlyTest('k')]],
    ['cl(); const l: array<f32, 2> = [k, 1.]; return l[0];', [onlyTest('k')]],
    ['cl(); const o: Q = { k }; return o.k;', [onlyTest('k')]],
    ['cl(); return w.p === w.q ? 1. : 2.;', [onlyTest('w.p'), onlyTest('w.q')]],
  ] as const)
    it(body, () => {
      expect(warningsOf(program(body))).toEqual([...said]);
    });
});

describe('TS8083 is given once for each value and each call', () => {
  for (const [body, said] of [
    ['cl(); const a = k + 1.; const b = k + 2.; return a + b + w.p;', [text('k'), text('w.p')]],
    ['cl(); dl(); return k + k;', [text('k')]],
    ['cl(); n = k; k = 3.; cl(); return n + k;', [text('k'), text('k')]],
    [
      'if (w.s > 5.) { cl(); } else { dl(); } return k + 1.;',
      [text('k', 'an f32', '(k ?? 0.)', 'The call of "dl"')],
    ],
    ['cl(); if (w.s > 5.) { k = 3.; dl(); return k ?? 1.; } return k + 1.;', [text('k')]],
    [
      'cl(); { const h = k; n += rd(h); } { const h = k; n += rd(h); } return n;',
      [copied('h'), copied('h')],
    ],
  ] as const)
    it(body, () => {
      expect(warningsOf(program(body))).toEqual([...said]);
    });
});

describe('TS8083 stays silent', () => {
  for (const body of [
    'return k + 1.;',
    'const r = k + 1.; cl(); return r;',
    'cl(); return (k ?? 0.) + 1.;',
    'cl(); if (k !== undefined) { return k + 1.; } return 9.;',
    'cl(); if (w.p !== undefined && w.q !== undefined) { return w.p === w.q ? 1. : 2.; } return 3.;',
    'cl(); if (w.v !== undefined) { w.v.x = 3.; w.v.add(1.); } return 1.;',
    'cl(); const h = k; if (h !== undefined) { return rd(h); } return 5.;',
    'for (let i = 0; i < 2; i++) { if (k !== undefined) { n += k; } cl(); } return n;',
    'cl(); k = 3.; return k + 1.;',
    'cl(); return w.v?.x ?? 5.;',
    'cl(); if (w.z != null) { return w.z?.x === n ? 1. : 2.; } return 3.;',
    'cl(); if (w.v != null) { return w.v?.x === n ? 1. : 2.; } return 3.;',
    'cl(); const h = k; return rd(h ?? j);',
    'cl(); return k === 0. ? 1. : 2.;',
    'cl(); return k === undefined ? 1. : 2.;',
    'cl(); return rd(k);',
    'cl(); const h = k; return h ?? 5.;',
    'cl(); const z = new W(); z.p = w.p; return z.p ?? 5.;',
    'set(3.); return k + w.p;',
    'set(3.); const h = k; return rd(h);',
    'const s2 = (x: vec2): void => { w.d = x; }; s2(vec2(3.)); return w.d.x;',
    'const s2 = (x: boolean): void => { w.b = x; }; s2(false); return w.b ? 1. : 2.;',
    'const s2 = (): void => { const x: f32 = 3.; k = (x); }; s2(); return k + 1.;',
    'const s2 = (x: f32): void => { k = x + 1.; }; s2(3.); return k + 1.;',
    'const o = new W(); const v: f32 = 3.; o.p = v; return w.p + 1.;',
    'const s2 = (): void => { let x: i32 = 3; w.i = x; }; s2(); return f32(w.i);',
    'const s2 = (): void => { w.v = new V(); w.d = vec2(3.); w.b = n > 1.; w.a = [1., 2.]; }; s2(); return w.v.x + w.d.x + w.a[0] + (w.b ? 1. : 0.);',
    'cl(); const h = k; return h === 0. ? 1. : 2.;',
    'const h = k; return h === n ? 1. : 2.;',
    'cl(); const h = k; if (h !== undefined) { return h === n ? 1. : 2.; } return 3.;',
  ])
    it(body, () => {
      bothTake(program(body));
    });

  it('beside an error', () => {
    const { result, editor } = bothHalves(program('const z: i32 = 1.5; cl(); return k + 1.;'));
    expect(result.diagnostics.map((d) => d.code)).toEqual(['TS8003']);
    expect(editor.filter((line) => line.includes('TS8083'))).toEqual([]);
  });

  it('where TypeScript itself refuses the read in a closure', () => {
    for (const body of [
      'cl(); const g = (): f32 => k + 1.; return g();',
      'const g = (): f32 => k + 1.; cl(); return g();',
    ]) {
      const { result, editor } = bothHalves(program(body));
      expect(result.diagnostics).toEqual([]);
      expect(editor).toEqual(["typescript 18048: 'k' is possibly 'undefined'."]);
    }
  });

  it('at the known limits', () => {
    for (const body of [
      'cl(); const h = w.v; return h.x;',
      'cl(); for (const e of w.a) { n += e; } return n;',
      'cl(); const q: array<f32, 2> = w.a; return q[1];',
      'cl(); return f32(w.a.length);',
      'cl(); const h = k; if (h !== undefined) { return 1.; } return h === n ? 1. : 2.;',
      'let p = 0.; [p, n] = [1., 2.]; cl(); return w.p + p;',
    ])
      bothTake(program(body));
    const generic =
      '"use typeshade";\nfunction g<T extends f32>(a: T): f32 { let k: f32 | undefined = 2.; const cl = (): void => { k = undefined; }; cl(); return k + 1.; }\nexport function t(): f32 { return 1.; }\n';
    bothTake(generic);
  });
});

describe('TS8083 counts a store that may be absent, whatever its value is', () => {
  for (const [name, setter] of [
    ['a type with undefined', 's2 = (x: f32 | undefined): void => { k = x; }; s2(3.);'],
    ['an optional parameter', 's2 = (x?: f32): void => { k = x; }; s2(3.);'],
    ['a name with no written type', 's2 = (): void => { const x = 3.; k = x; }; s2();'],
    ['a name of an outer function', 'x: f32 = 3.; const s2 = (): void => { k = x; }; s2();'],
    [
      'a shadowed name',
      's2 = (x: f32): void => { { const x: f32 | undefined = undefined; k = x; } }; s2(3.);',
    ],
    [
      'a setter that also clears',
      's2 = (x: f32): void => { if (x > 5.) { k = undefined; } else { k = x; } }; s2(3.);',
    ],
  ] as const)
    it(name, () => {
      expect(warningsOf(program(`const ${setter} return k + 1.;`))).toEqual([
        text('k', 'an f32', '(k ?? 0.)', 'The call of "s2"'),
      ]);
    });

  it('a type of the file with the name of a builtin type', () => {
    const source =
      '"use typeshade";\ntype f32 = i32 | undefined;\nexport function t(): i32 {\n  let k: i32 | undefined = 2; const s2 = (x: f32): void => { k = x; }; s2(undefined);\n  return k + 1;\n}\n';
    expect(warningsOf(source)).toEqual([text('k', 'an i32', '(k ?? 0)', 'The call of "s2"')]);
  });

  it('another function of the same name, since the walk goes by name', () => {
    const other =
      'function other(): f32 { let k: f32 | undefined = 2.; const s2 = (): void => { k = undefined; }; s2(); return k ?? 1.; }\n';
    const source = program('const s2 = (): void => { k = 3.; }; s2(); return k + 1.;');
    expect(warningsOf(source)).toEqual([]);
    expect(warningsOf(source + other)).toEqual([
      text('k', 'an f32', '(k ?? 0.)', 'The call of "s2"'),
    ]);
  });

  it('a setter before the call that clears', () => {
    expect(warningsOf(program('set(3.); cl(); return k + 1.;'))).toEqual([text('k')]);
    expect(warningsOf(program('cl(); set(3.); return k + 1.;'))).toEqual([text('k')]);
  });
});

describe('TS8083 is about the reads of the checked file', () => {
  it('gives the line as the author wrote it in a file with an import', () => {
    const source = `"use typeshade";
import { lib } from "./lib.shade.js";
class P { x: f32 | undefined = 1.; }
export function t(v: f32): f32 {
  const a = new P(); const b = new P(); a.x = lib();
  b.x = v > 1. ? undefined : v + 1000. * 2000. * 3000. * 4000.;
  return a.x + 1.;
}
`;
    const readDocument = (name: string): string | undefined =>
      name === '/a/lib.shade.ts'
        ? '"use typeshade";\n\n\nexport function lib(): f32 { return 1.; }\n'
        : undefined;
    const { diagnostics } = compile(source, { fileName: '/a/main.shade.ts', readDocument });
    const service = createTypeshadeLanguageService({ readDocument });
    service.openDocument('/a/main.shade.ts', source);
    expect(diagnostics.map((d) => d.message.split(' may ')[0])).toEqual(['The write on line 6']);
    expect(service.getDiagnostics('/a/main.shade.ts').map((d) => d.message)).toEqual(
      diagnostics.map((d) => d.message),
    );
  });

  const LIB =
    '"use typeshade";\nexport function lib(): f32 {\n  let k: f32 | undefined = 2.;\n  const cl = (): void => { k = undefined; };\n  cl();\n  return k + 1.;\n}\n';
  const MAIN =
    '"use typeshade";\nimport { lib } from "./lib.shade.js";\nexport function t(): f32 {\n  let k: f32 | undefined = 2.;\n  const cl = (): void => { k = undefined; };\n  cl();\n  return k + lib();\n}\n';
  const files: Readonly<Record<string, string>> = {
    '/a/lib.shade.ts': LIB,
    '/a/main.shade.ts': MAIN,
  };
  const readDocument = (name: string): string | undefined => files[name];
  for (const [file, source] of Object.entries(files))
    it(file, () => {
      const own = [[file, source.slice(0, source.indexOf('return k')).split('\n').length, 10]];
      const compiled = compile(source, { fileName: file, readDocument }).diagnostics;
      expect(compiled.map((d) => [d.fileName, d.line, d.character])).toEqual(own);
      const service = createTypeshadeLanguageService({ readDocument });
      service.openDocument(file, source);
      const editor = service.getDiagnostics(file);
      expect(
        editor.map((d) => [file, d.range.start.line + 1, d.range.start.character + 1]),
      ).toEqual(own);
      expect(editor.map((d) => d.message)).toEqual(compiled.map((d) => d.message));
      expect(editor.map((d) => d.message)).toEqual([text('k').message]);
    });
});
