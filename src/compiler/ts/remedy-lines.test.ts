// Verifies: Rule 6.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileTsSource } from './source-file.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { frontEndSources, remedySitesIn } from './remedy-lines/sites.js';
import { applyRemedy, declaredNameOf, remedyLines } from './remedy-lines/apply.js';

const errorsOf = (source: string): string[] =>
  compileTsSource(source)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

function editorDiagnostics(source: string): string[] {
  const service = createTypeshadeLanguageService();
  service.openDocument('remedy.ts', source);
  return service.getDiagnostics('remedy.ts').map((d) => `${d.source} ${d.code} ${d.message}`);
}

function remediesOf(program: string): string[] {
  const lines = [
    ...new Set(compileTsSource(program).diagnostics.flatMap((d) => remedyLines(d.message))),
  ];
  expect(lines, 'the program is refused by no sentence that names a line').not.toEqual([]);
  for (const name of new Set(lines.map(declaredNameOf))) {
    expect(
      lines.filter((line) => declaredNameOf(line) === name),
      `two refusals name two different lines for "${String(name)}": an author pastes one of ` +
        'them, and this test would measure only the last',
    ).toHaveLength(1);
  }
  return lines;
}

interface EditorHole {
  readonly diagnostics: readonly string[];
  readonly why: string;
}

function checkRemedies(program: string, hole?: EditorHole): string[] {
  const lines = remediesOf(program);
  const fixed = lines.reduce(applyRemedy, program);
  expect(errorsOf(fixed), `after writing ${JSON.stringify(lines)}`).toEqual([]);
  expect<unknown>(
    editorDiagnostics(fixed),
    hole === undefined ? `after writing ${JSON.stringify(lines)}` : hole.why,
  ).toEqual(hole?.diagnostics ?? []);
  return lines;
}

const constWholeWrite = (name: string): EditorHole => ({
  diagnostics: [`typescript 2588 Cannot assign to '${name}' because it is a constant.`],
  why:
    `a whole-binding write is TS2588 in the editor because a binding is declared const; ` +
    `the compiler takes it, and surface §49 has the row`,
});

const write = (decl: string, body: string): string =>
  `"use typeshade"
interface Params { scale: f32 }
${decl}
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  ${body}
}
`;

describe('the type a remedy spells is the one an author writes', () => {
  const shapes: readonly {
    what: string;
    decl: string;
    body: string;
    names: string;
    hole?: EditorHole;
  }[] = [
    {
      what: 'a scalar',
      decl: 'declare const s: storage<f32, "read">',
      body: 's = 1.',
      names: 'declare const s: storage<f32, "read_write">',
      hole: constWholeWrite('s'),
    },
    {
      what: 'an f32 vector',
      decl: 'declare const v: storage<vec2, "read">',
      body: 'v.x = 1.',
      names: 'declare const v: storage<vec2, "read_write">',
    },
    {
      what: 'an integer vector',
      decl: 'declare const iv: storage<vec4i, "read">',
      body: 'iv.x = 1',
      names: 'declare const iv: storage<vec4i, "read_write">',
    },
    {
      what: 'a vector inside an array',
      decl: 'declare const a: storage<array<vec4>, "read">',
      body: 'a[gid.x] = vec4(1.)',
      names: 'declare const a: storage<array<vec4>, "read_write">',
    },
    {
      what: 'a matrix',
      decl: 'declare const m: storage<mat2x3, "read">',
      body: 'm[0] = vec3(1.)',
      names: 'declare const m: storage<mat2x3, "read_write">',
    },
    {
      what: 'a square matrix, whose alias is the shorthand',
      decl: 'declare const m4: storage<mat4, "read">',
      body: 'm4[0] = vec4(1.)',
      names: 'declare const m4: storage<mat4x4, "read_write">',
    },
    {
      what: 'an emulated double',
      decl: 'declare const d: storage<f64, "read">',
      body: 'd = f64(1.)',
      names: 'declare const d: storage<f64, "read_write">',
      hole: constWholeWrite('d'),
    },
    {
      what: 'an emulated-double vector',
      decl: 'declare const dv: storage<array<vec2f64>, "read">',
      body: 'dv[gid.x] = vec2f64(f64(1.), f64(2.))',
      names: 'declare const dv: storage<array<vec2f64>, "read_write">',
    },
    {
      what: 'a lane of a vector of doubles',
      decl: 'declare const dv: storage<array<vec2f64>, "read">',
      body: 'dv[gid.x].x = 1.',
      names: 'declare const dv: storage<array<vec2f64>, "read_write">',
    },
    {
      what: 'a column of a matrix of doubles',
      decl: 'declare const md: storage<mat3<f64>, "read">',
      body: 'md[0] = vec3f64(1., 2., 3.)',
      names: 'declare const md: storage<mat3x3<f64>, "read_write">',
    },
    {
      what: 'a struct',
      decl: 'declare const p: storage<Params, "read">',
      body: 'p.scale = 1.',
      names: 'declare const p: storage<Params, "read_write">',
    },
    {
      what: 'an array of structs',
      decl: 'declare const ps: storage<array<Params>, "read">',
      body: 'ps[gid.x].scale = 1.',
      names: 'declare const ps: storage<array<Params>, "read_write">',
    },
    {
      what: 'a sized array',
      decl: 'declare const xs: storage<array<f32, 4>, "read">',
      body: 'xs[0] = 1.',
      names: 'declare const xs: storage<array<f32, 4>, "read_write">',
    },
    {
      what: 'an atomic, which only the compiler refuses (Appendix B, rule 6.2)',
      decl: 'declare const bins: storage<array<atomic<u32>>, "read">',
      body: 'atomicAdd(bins[gid.x], 1)',
      names: 'declare const bins: storage<array<atomic<u32>>, "read_write">',
    },
  ];

  for (const shape of shapes) {
    it(`${shape.what}: ${shape.names}`, () => {
      const program = write(shape.decl, shape.body);
      expect(remediesOf(program)).toEqual([shape.names]);
      checkRemedies(program, shape.hole);
    });
  }
});

describe('every refusal that names a line names one that compiles', () => {
  const cases: readonly {
    what: string;
    site: string;
    program: string;
    names?: string;
    hole?: EditorHole;
  }[] = [
    {
      what: 'a write through a read binding',
      site: 'context.ts writableRemedy, reached from lower/statement.ts',
      program: write('declare const src: storage<array<f32>, "read">', 'src[gid.x] = 1.'),
    },
    {
      what: 'a compound write through a read binding',
      site: 'context.ts writableRemedy, reached from lower/statement.ts',
      program: write('declare const src: storage<array<f32>, "read">', 'src[gid.x] += 1.'),
    },
    {
      what: 'an increment of a read binding',
      site: 'context.ts writableRemedy, reached from lower/control.ts',
      program: write('declare const n: storage<u32, "read">', 'n++'),
      hole: constWholeWrite('n'),
    },
    {
      what: 'a mutating method on a class-typed read binding',
      site: 'context.ts writableRemedy, reached from lower/class-methods.ts',
      program: `"use typeshade";
class Acc {
  total: f32 = 0. as f32;
  add(x: f32): void { this.total = this.total + x; }
}
declare const acc: storage<Acc, "read">;
@compute([64, 1, 1]) export function k(): void {
  acc.add(1.);
}
`,
    },
    {
      what: 'an atomic builtin on a read binding',
      site: 'context.ts writableRemedy, reached from lower/atomics.ts',
      program: write('declare const b: storage<array<atomic<u32>>, "read">', 'atomicAdd(b[0], 1)'),
    },
    {
      what: 'a CALL-form binding written through, which names the call form back',
      site: 'context.ts writableRemedy with the call form recorded by bindings.ts',
      program: write('const xs = storage<array<f32>, "read">({ binding: 3 })', 'xs[gid.x] = 1.'),
      names: 'const xs = storage<array<f32>, "read_write">({ binding: 3 })',
    },
    {
      what: 'a CALL-form binding with no options, whose empty argument list is kept',
      site: 'context.ts writableRemedy with the call form recorded by bindings.ts',
      program: write('const xs = storage<array<f32>, "read">()', 'xs[gid.x] = 1.'),
      names: 'const xs = storage<array<f32>, "read_write">()',
    },
    {
      what: 'a CALL-form binding whose slot is positional, which the remedy carries',
      site: 'context.ts writableRemedy with the call form recorded by bindings.ts',
      program: write('const xs = storage<array<f32>, "read">(1, 2)', 'xs[gid.x] = 1.'),
      names: 'const xs = storage<array<f32>, "read_write">(1, 2)',
    },
    {
      what: 'declare let on a storage binding',
      site: 'bindings.ts fromType, the keyword arm',
      program: write('declare let counts: storage<array<u32>>', 'counts[gid.x] = 1'),
    },
    {
      what: 'declare let on a storage binding that asked for read',
      site: 'bindings.ts fromType, the keyword arm reading the access word',
      program: write('declare let counts: storage<array<u32>, "read">', 'let n = counts[0]'),
    },
    {
      what: 'declare let on a uniform binding',
      site: 'bindings.ts fromType, the keyword arm',
      program: write('declare let gain: uniform<f32>', 'let n = gain * 2.'),
    },
    {
      what: 'declare let on a global of the host',
      site: 'host-functions/global-signature.ts, the keyword arm',
      program: write('declare let gain: extern<f32>', 'let n = gain * 2.'),
    },
    {
      what: 'a bind group on a global of the host',
      site: 'bindings.ts, the group arm of a global of the host',
      program: write('declare const gain: group<1, extern<f32>>', 'let n = gain * 2.'),
    },
    {
      what: 'a wrapper inside extern<T>',
      site: 'host-functions/global-signature.ts, the wrapper arm',
      program: write('declare const gain: extern<uniform<f32>>', 'let n = gain * 2.'),
    },
    {
      what: 'a call-form storage binding declared let',
      site: 'bindings.ts fromCall, the keyword arm',
      program: write('let xs = storage<array<f32>>()', 'xs[gid.x] = 1.'),
    },
    {
      what: 'a call-form uniform binding declared let',
      site: 'bindings.ts fromCall, the keyword arm',
      program: write('let gain = uniform<f32>()', 'let n = gain * 2.'),
    },
    {
      what: 'the retired { access } option',
      site: 'bindings.ts fromCall, the option arm',
      program: write(
        'const ys = storage<array<f32, 4>>({ binding: 3, access: "read_write" })',
        'ys[0] = 1.',
      ),
    },
    {
      what: 'the retired { access } option with a word that is not one of the two',
      site: 'bindings.ts fromCall, the option arm, through the word check',
      program: write(
        'const ys = storage<array<f32, 4>>({ binding: 3, access: "write" })',
        'ys[0] = 1.',
      ),
    },
    {
      what: 'the retired { access } option on a uniform, which has no mode to move',
      site: 'bindings.ts fromCall, the option arm, the uniform sentence',
      program: write(
        'const cam = uniform<f32>({ binding: 3, access: "read_write" })',
        'let n = cam',
      ),
    },
    {
      what: 'an atomic in a uniform binding',
      site: 'bindings.ts fromType, the atomic arm',
      program: write('declare const bins: uniform<array<atomic<u32>>>', 'atomicAdd(bins[0], 1)'),
    },
    {
      what: 'a sampler wrapped in an address space',
      site: 'bindings.ts fromType, the handle arm',
      program: `"use typeshade";
declare const tex: texture_2d<f32>;
declare const smp: uniform<sampler>;
@fragment export function f(pos: builtin<"position">): vec4 {
  return textureSample(tex, smp, pos.xy);
}
`,
    },
    {
      what: 'a group that is no whole number, which names a binding in group 1',
      site: 'bindings/group-type.ts unwrapGroup',
      program: `"use typeshade";
interface Obj { scale: f32 }
declare const obj: group<-1, uniform<Obj>>;
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  let n = obj.scale;
}
`,
      names: 'declare const obj: group<1, uniform<Obj>>',
    },
    {
      what: 'a group above the largest i32, which names a binding in group 1',
      site: 'bindings/group-type.ts unwrapGroup, the range sentence',
      program: `"use typeshade";
interface Obj { scale: f32 }
declare const obj: group<2147483648, uniform<Obj>>;
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  let n = obj.scale;
}
`,
      names: 'declare const obj: group<1, uniform<Obj>>',
    },
    {
      what: 'a call-form group that is no whole number, which names a free group',
      site: 'bindings/call-slot.ts slotRefusal',
      program: `"use typeshade";
interface Obj { scale: f32 }
const obj = uniform<Obj>({ group: -1 });
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  let n = obj.scale;
}
`,
      names: 'const obj = uniform<Obj>({ group: 1 })',
    },
    {
      what: 'a resource type on a plain top-level let, which needs declare',
      site: 'module-vars.ts lowerPlain',
      program: `"use typeshade";
let src: storage<array<f32>>;
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  let n = src[gid.x];
}
`,
      names: 'declare const src: storage<array<f32>, "read_write">',
    },
    {
      what: 'a resource type on a plain top-level let, WRITTEN through',
      site: 'module-vars.ts lowerPlain, the access mode the keyword asked for',
      program: `"use typeshade";
let dst: storage<array<f32>>;
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  dst[gid.x] = 1.;
}
`,
      names: 'declare const dst: storage<array<f32>, "read_write">',
    },
    {
      what: 'a plain top-level let that already named its access mode',
      site: 'module-vars.ts lowerPlain, quoting the author back',
      program: `"use typeshade";
let src: storage<array<f32>, "read">;
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  let n = src[gid.x];
}
`,
      names: 'declare const src: storage<array<f32>, "read">',
    },
    {
      what: 'a uniform on a plain top-level let, which has no mode to name',
      site: 'module-vars.ts lowerPlain',
      program: `"use typeshade";
let gain: uniform<f32>;
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  let n = gain * 2.;
}
`,
      names: 'declare const gain: uniform<f32>',
    },
  ];

  for (const c of cases) {
    it(`${c.what} (${c.site})`, () => {
      const lines = checkRemedies(c.program, c.hole);
      if (c.names !== undefined) expect(lines).toEqual([c.names]);
    });
  }

  it('names the call form because the declare form is a second resource beside it', () => {
    const call = 'const xs = storage<array<f32>, "read">({ binding: 3 })';
    const decl = 'declare const xs: storage<array<f32>, "read_write">';
    const program = write(call, 'xs[gid.x] = 1.');
    expect(errorsOf(program.replace(call, `${decl}\n${call}`))).toEqual([
      'TS8023 Duplicate resource "xs".',
    ]);
    expect(errorsOf(program.replace(call, `${call}\n${decl}`))).toEqual([
      'TS8023 Duplicate resource "xs".',
      'TS8005 Cannot assign to "xs" — it is a read-only resource. Write ' +
        '"const xs = storage<array<f32>, "read_write">({ binding: 3 })" to write to it.',
    ]);
  });

  it('names no line for a write no access mode would permit', () => {
    const program = write('declare const src: storage<array<f32>>', 'src.length = 2');
    const messages = compileTsSource(program)
      .diagnostics.filter((d) => d.category === 'error')
      .map((d) => `${d.code} ${d.message}`);
    expect(messages).toEqual([
      'TS8018 Cannot assign to "src.length" — it is not a field, component or element.',
    ]);
    expect(messages.flatMap(remedyLines)).toEqual([]);
  });

  it('names a shape, not a line, for a resource with no type argument', () => {
    const storage = errorsOf(write('let s: storage', 'let n = 1.'));
    expect(storage).toEqual([
      'TS8033 "s" is a storage binding the host provides, and needs declare: write ' +
        '"declare const s: storage<...>".',
    ]);
    const uniform = errorsOf(write('let u: uniform', 'let n = 1.'));
    expect(uniform).toEqual([
      'TS8033 "u" is a uniform binding the host provides, and needs declare: write ' +
        '"declare const u: uniform<...>".',
    ]);
    expect([...storage, ...uniform].flatMap(remedyLines)).toEqual([]);
  });
});

describe('a refusal names no line when it could not make the line good', () => {
  const noPlace: readonly {
    what: string;
    read: string;
    writable: string;
    body: string;
    says: readonly string[];
  }[] = [
    {
      what: 'a matrix with no emulated-double form, recovered',
      read: 'declare const mnd: storage<mat2x3<f64>, "read">',
      writable: 'declare const mnd: storage<mat2x3<f64>, "read_write">',
      body: 'mnd[0] = vec3f64(f64(1.), f64(2.), f64(3.))',
      says: ['TS8027 mat2x3<f64> is not supported yet: a matrix of doubles is square'],
    },
    {
      what: 'an array of an unknown element type, recovered',
      read: 'declare const vh: storage<array<vec2h>>',
      writable: 'declare const vh: storage<array<vec2h>, "read_write">',
      body: 'vh[0] = vec2h(1., 2.)',
      says: [
        'TS8002 Unknown type "vec2h"',
        'TS8004 Unknown function "vec2h". Did you mean "vec2"?',
      ],
    },
    {
      what: 'a swizzle that names a component twice',
      read: 'declare const v: storage<vec4>',
      writable: 'declare const v: storage<vec4, "read_write">',
      body: 'v.xx = vec2(1., 2.)',
      says: ['TS8018 Cannot assign to the swizzle ".xx"'],
    },
  ];

  for (const row of noPlace) {
    it(`${row.what}: the same sentences on either mode, and no line`, () => {
      const messages = errorsOf(write(row.read, row.body));
      expect(messages).toHaveLength(row.says.length);
      row.says.forEach((open, i) => expect(messages[i]).toContain(open));
      expect(messages.flatMap(remedyLines), 'a line the pasted program would refuse').toEqual([]);
      expect(errorsOf(write(row.writable, row.body))).toEqual(messages);
    });
  }

  const recovered: readonly { what: string; decl: string; body: string; first: string }[] = [
    {
      what: 'a matrix with no emulated-double form',
      decl: 'declare const mnd: storage<mat2x3<f64>, "read">',
      body: 'mnd = mat2x3(vec3(1.), vec3(2.))',
      first: 'TS8027 mat2x3<f64> is not supported yet: a matrix of doubles is square',
    },
    {
      what: 'a scalar this surface does not have',
      decl: 'declare const q: storage<f16, "read">',
      body: 'q = 1.',
      first: 'TS8002 Unknown type "f16"',
    },
    {
      what: 'a scalar this surface does not have, incremented',
      decl: 'declare const nn: storage<u64, "read">',
      body: 'nn++',
      first: 'TS8002 Unknown type "u64"',
    },
  ];

  for (const row of recovered) {
    it(`${row.what}: the read-only sentence, and no line built from it`, () => {
      const name = /const (\w+)/.exec(row.decl)![1]!;
      const messages = errorsOf(write(row.decl, row.body));
      expect(messages).toHaveLength(2);
      expect(messages[0]).toContain(row.first);
      expect(messages[1]).toBe(`TS8005 Cannot assign to "${name}" — it is a read-only resource.`);
      expect(messages.flatMap(remedyLines)).toEqual([]);
    });
  }
});

const HERE = dirname(fileURLToPath(import.meta.url));

describe('every refusal that names a line is pinned above', () => {
  const expected: readonly { file: string; sites: number; lines: number; note: string }[] = [
    {
      file: 'bindings/group-type.ts',
      sites: 2,
      lines: 2,
      note: 'the sentence of a group that is no whole number, and the sentence of a group above the largest i32; each names the binding in group 1',
    },
    {
      file: 'bindings/call-slot.ts',
      sites: 1,
      lines: 1,
      note: 'the sentence of a call-form group or binding that is no slot number, which names the call with a slot that no earlier binding holds',
    },
    {
      file: 'bindings/call-options.ts',
      sites: 2,
      lines: 2,
      note: 'the two { access } sentences of the call form, which name the storage or uniform call to write',
    },
    {
      file: 'bindings.ts',
      sites: 4,
      lines: 4,
      note: 'the keyword arm of the declare form, the atomic arm, the handle arm and the bind group on a global of the host (change 0209)',
    },
    {
      file: 'bindings/from-call.ts',
      sites: 1,
      lines: 1,
      note: 'the keyword arm of the call form, moved out of bindings.ts with fromCall',
    },
    {
      file: 'binding-records.ts',
      sites: 1,
      lines: 1,
      note: 'writableRemedy names the one replacement declaration; unsafe class base views now say to keep the concrete type, rather than quote a line to write (class-upcasts.test.ts)',
    },
    {
      file: 'module-vars.ts',
      sites: 1,
      lines: 1,
      note: 'the resource that needs declare; the one sentence names a line, except for a resource with no type argument, where it names a `storage<...>` shape and the case above pins that',
    },
    {
      file: 'generic-structs.ts',
      sites: 2,
      lines: 0,
      note: 'quotes a type argument to add at the use sites, and a `new X<f32>(…)` shape: neither is a declaration line',
    },
    {
      file: 'mixins.ts',
      sites: 1,
      lines: 0,
      note: 'quotes the `class X extends Base` clause to write, not a whole declaration',
    },
    {
      file: 'type-map.ts',
      sites: 2,
      lines: 0,
      note: 'quotes a payload-bearing optional type, `T | null` or `T | undefined`, for an absent-only type: a type, not a declaration (changes 0088, 0098)',
    },
    { file: 'structs/property-member.ts', sites: 2, lines: 0, note: 'quotes a member shape' },
    { file: 'structs/abstract-checks.ts', sites: 1, lines: 0, note: 'quotes a member shape' },
    {
      file: 'lower/counter-reading.ts',
      sites: 1,
      lines: 0,
      note: 'names `f32(i) / 2` for the `/` over a loop counter in a float position: an expression, no declaration; `lower/counter-reading.test.ts` applies it and holds the result to compile clean in both halves (change 0207)',
    },
    {
      file: 'lower/expression-prop/object-literal.ts',
      sites: 1,
      lines: 0,
      note: 'quotes `name: ...`, the property shape a shorthand should be written as',
    },
    {
      file: 'lower/statement.ts',
      sites: 1,
      lines: 0,
      note: 'the array-pattern refusal names an EXAMPLE read (`const x = v.x`) that name no declaration in the program; the do-while refusal quotes a `while (c) { … }` shape',
    },
    {
      file: 'lower/statement/writable.ts',
      sites: 2,
      lines: 0,
      note: 'two refusals say a body cannot `write "this"`, which is prose and names nothing to write',
    },
    {
      file: 'lower/array-methods/written-receiver.ts',
      sites: 1,
      lines: 0,
      note: 'a captured name to write (0079)',
    },
    { file: 'lower/array-methods/value-refusals.ts', sites: 1, lines: 0, note: 'a findIndex call' },
    { file: 'lower/class-access/super-access.ts', sites: 2, lines: 0, note: 'a member access' },
    { file: 'lower/static-field-access.ts', sites: 1, lines: 0, note: 'a member access to write' },
    {
      file: 'lower/function.ts',
      sites: 2,
      lines: 0,
      note: 'quotes a setter signature with its type left open and a return type annotation for a void function returning a value; neither is a complete declaration to replace',
    },
    {
      file: 'lower/function/return-checks.ts',
      sites: 1,
      lines: 0,
      note: 'quotes a paired return-expression edit around a newline; it is no complete declaration to replace',
    },
    {
      file: 'lower/function-signature.ts',
      sites: 1,
      lines: 0,
      note: 'a parameter type left open',
    },
    {
      file: 'host-functions/needs-body.ts',
      sites: 1,
      lines: 0,
      note: 'the `declare function f(…)` head with its parameters and result left open (change 0209)',
    },
    {
      file: 'host-functions/global-signature.ts',
      sites: 2,
      lines: 2,
      note: 'declare let on a global of the host and a wrapper inside extern<T> name the declare const line (change 0209)',
    },
    {
      file: 'host-functions/host-signature.ts',
      sites: 1,
      lines: 0,
      note: 'the `declare function f(…): T` shape with its parameters and result left open (change 0209)',
    },
    { file: 'lower/function-signature/parameters.ts', sites: 3, lines: 0, note: 'shapes' },
    {
      file: 'lower/function-signature/pattern-default.ts',
      sites: 1,
      lines: 0,
      note: 'names two edits, an optional parameter `z?: f32` and a first statement of the body: neither is a declaration of the program; `parameter-destructuring-refusals.test.ts` applies both and holds the result to compile clean in both halves with its value',
    },
    { file: 'lower/function-signature/stage.ts', sites: 1, lines: 0, note: 'an attribute edit' },
    {
      file: 'lower/expression/kindless-division.ts',
      sites: 4,
      lines: 0,
      note: "names `u32(0xF0000000) >> 28` for a `>>` over a written number only a u32 holds whose u32 and TypeScript readings differ: an expression, not a declaration; `use-inference.test.ts` applies it and holds the result to compile clean in both halves with the u32 value (issue 1261, the owner's decision of 2026-11-11). The second names the edit for a `/` of a tree of written integers whose quotient is no integer (verdict 4 of THE RULE in `lit-coerce.ts`): `f32(1 | 2) / 2`, or `i32(1 << 3) / 3` beside an integer peer; `use-inference.test.ts` applies each and holds it to compile clean in both halves (D-b). The third names the one edit that chooses the division of a tree whose operand no integer type holds, `f32(4294967296)/3`, where the module's edits do not compile together (the owner's decision of 2026-11-12); `use-inference.test.ts` applies it and holds that the refusal is gone and no error is added in both halves. The fourth names the comparison of the quotient beside a typed integer in f32, `f32(5 | 0) / 2 > f32(ii)`, an expression; `issue-2603-typed-comparison-edit.test.ts` applies it in both halves (the owner's decision of 2026-12-22).",
    },
    {
      file: 'lower/function-types.ts',
      sites: 1,
      lines: 0,
      note: 'quotes a parameter annotation, `p: f32`, not a declaration',
    },
    {
      file: 'decorated-form.ts',
      sites: 1,
      lines: 0,
      note: "names a parameter's or field's attribute type, which is no declaration; `typeshade migrate` writes it (a stage attribute is the entry's form since change 0130, and has no sentence here)",
    },
    {
      file: 'abstract-const.ts',
      sites: 2,
      lines: 0,
      note: 'names one edit for a `/` that reaches a constant of no fixed type, built from the source of the `/`: the constant declared with the type the position asks, or the `/` with each value converted; the author chooses which division is meant, so no case pastes it mechanically here; `abstract-const.test.ts` applies each edit and holds the result to compile clean in both halves (change 0134). The second names the edit for a `/` over a bitwise expression of written integers, `f32(1 | 2) / 2` or the declaration with its type for a `/=`; `use-inference.test.ts` applies each and holds it to compile clean in both halves (issue 1261, D-b)',
    },
    {
      file: 'abstract-const/message-edits.ts',
      sites: 1,
      lines: 0,
      note: 'names `f32(…)` around a tree of written integers in a position that takes an `f32` (`Write "f32(K)" for the float value.`, E3 of 2026-11-13); the module\'s check verifies it, and `ts-syntax.test.ts` and `use-inference.test.ts` apply it in both halves',
    },
    {
      file: 'abstract-const/edit-patterns.ts',
      sites: 1,
      lines: 0,
      note: "no sentence: the pattern that reads back the edit of a refused `>>` over a written `u32`, `u32(0xF0000000) >> 28`, so that the module's check verifies it with the other edits (F6 of the fourteenth review of #1272); the differential test applies it",
    },
    {
      file: 'abstract-const/readings-refusals.ts',
      sites: 2,
      lines: 0,
      note: "names the edit of a value whose u32 bits and TypeScript value differ (the owner's decision of 2026-11-12, D2, and change 0202): `u32(x)` or `i32(x)`, an expression, or the declaration or store of the variable with that conversion, `let a = u32(3000000000|0)`; the module's check verifies each with the other edits (Amendment A6), and `use-inference.test.ts`, `written-type-two-readings.test.ts` and the differential test apply each and hold the result to compile clean in both halves",
    },
    {
      file: 'lower/class-methods/early-fields.ts',
      sites: 1,
      lines: 0,
      note: 'names the head of the method that replaces a field holding a function, `v(…) { … }`, with its parameters and its body left open: a head and no whole member; `constructor-overrides.test.ts` holds an override written as a method to its value in both halves (#3101)',
    },
    {
      file: 'lower/class-methods/unready-functions.ts',
      sites: 1,
      lines: 0,
      note: 'names the head of the method that replaces a field holding a function, `f(…) { … }`, as `early-fields.ts` does; `mixins-construction.test.ts` holds the program with the methods to its value in both halves (#3237)',
    },
    {
      file: 'lower/class-methods/redeclared-fields.ts',
      sites: 1,
      lines: 0,
      note: 'names the modifier `declare` to write before a field: an edit of the declaration that is there; `redeclared-fields.test.ts` takes `declare b: f32;`',
    },
    {
      file: 'lower/readonly-promise.ts',
      sites: 1,
      lines: 1,
      note: 'a write through a readonly storage binding names its read_write declaration; for a parameter or a field it names the writable type, which is no declaration; readonly-ts-arrays.test.ts pastes the line back and compiles both halves (change 0114, S1)',
    },
    {
      file: 'host-functions/pure-mark.ts',
      sites: 1,
      lines: 0,
      note: 'names the head of the declaration that replaces `@pure()`, `@pure declare function h(…)`, with its parameters left open: a head and no whole declaration; `pure-mark.test.ts` holds the program without the parentheses to compile clean in both halves (change 0218)',
    },
    {
      file: 'numeric-suffix.ts',
      sites: 1,
      lines: 0,
      note: 'names the number to write in place of a suffixed one (`2`, `0xFF`): an expression, no declaration; `numeric-suffix.test.ts` holds the bare number accepted beside the same operand in both halves (Rules 5.1, 12.5)',
    },
    {
      file: 'stage-call.ts',
      sites: 2,
      lines: 0,
      note: 'names the head of the declaration that replaces a refused stage call, `@vertex export function vs(…)`, with its parameters left open, and of the one that replaces `export default` on an entry, `export function k`: a head and no whole declaration; `typeshade migrate` writes each, and `stage-call.test.ts` holds the file it writes to compile clean in both halves (changes 0130 and 0140)',
    },
    {
      file: 'function-values/refused-for-now.ts',
      sites: 1,
      lines: 0,
      note: 'names the change of two sets of string literals into one, which only the author can choose: no declaration; `function-value-ids.test.ts` holds the refusal in both halves, and the types of one set accepted beside it (Rules 7.10, 8.17)',
    },
    {
      file: 'type-map/script-declarations.ts',
      sites: 1,
      lines: 0,
      note: 'names the statement `export {};` that makes the file a module, where the declaration is its own (Rule 4.2): a statement and no declaration; `script-declarations.test.ts` adds it to a refused program of each of the three sentences and compiles both halves (change 0217)',
    },
  ];

  it('finds the sites this test was written against, and no others', () => {
    const found = frontEndSources(HERE)
      .map((path) => ({
        file: path.slice(HERE.length + 1).replaceAll('\\', '/'),
        sites: remedySitesIn(path),
      }))
      .filter((row) => row.sites.length > 0)
      .sort((a, b) => a.file.localeCompare(b.file));
    expect(
      found.map((row) => `${row.file} x${row.sites.length}`),
      'a refusal names a line to write and nothing above pastes it back: add a case, or a row ' +
        'with the reason the line cannot be applied mechanically',
    ).toEqual(
      [...expected]
        .sort((a, b) => a.file.localeCompare(b.file))
        .map((row) => `${row.file} x${row.sites}`),
    );
  });

  it('sees no quoted line in the refusal that offers one in parentheses', () => {
    const offer = compileTsSource(`"use typeshade";
export function f(): u32 {
  let c: atomic<u32> = 0;
  return 1;
}
`).diagnostics.map((d) => d.message);
    expect(offer).toEqual([
      'atomic<u32> lives in storage or workgroup memory only: declare it inside a storage ' +
        'binding (declare const counters: storage<array<atomic<u32>>, "read_write">) or a ' +
        'workgroup variable (let tile: workgroup<array<atomic<u32>, 64>>), not as a local.',
    ]);
    expect(offer.flatMap(remedyLines)).toEqual([]);
    expect(remedySitesIn(join(HERE, 'lower', 'atomics.ts'))).toEqual([]);
  });

  it('pastes back every sentence that quotes a whole declaration', () => {
    expect(expected.reduce((n, row) => n + row.lines, 0)).toBe(15);
  });
});
