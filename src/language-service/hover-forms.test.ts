// Verifies: Rule 12.7

import { describe, expect, it } from 'bun:test';
import { isRemovedCall } from '../compiler/ts/removed-names.js';
import { compileTsSource } from '../compiler/ts/source-file.js';
import { COREDEF } from '../core/builtins/coredef.js';
import { claimOf, OVERLAID_COREDEF } from '../core/builtins/overlay.js';
import { resolveBuiltinRow } from '../core/builtins/resolve.js';
import { HEAD, instancesOf, witnessOf } from '../testing/coredef-witness.js';
import { paramName } from './builtin-signatures.js';
import { FUNCTION_DOCS, MATH_MEMBER_DOCS } from './docs.js';
import { spellShaderType } from './hover/spell-type.js';
import { bothRefuse, bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const EMULATION = /\bnumber\b|\bNumeric\b|Vec64Any|VecFor\d|ScalarOf|ReadView|\ba\d+\b/;
const firstLineOf = (contents: string | undefined): string => (contents ?? '').split('\n')[1] ?? '';

function open(source: string) {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.shade.ts', source);
  const at = (offset: number) => service.positionAt('a.shade.ts', offset);
  return {
    service,
    hover: (offset: number): string | undefined =>
      service.getHover('a.shade.ts', at(offset))?.contents,
    help: (offset: number) => service.getSignatureHelp('a.shade.ts', at(offset)),
    complete: (offset: number) => service.getCompletions('a.shade.ts', at(offset)),
  };
}

const matchers = COREDEF.matchers;
const supportedRows = OVERLAID_COREDEF.rows.filter(
  (r) => r.kind === 'fn' && claimOf(r, matchers)?.status === 'SUPPORTED' && !isRemovedCall(r.name),
);
const witnessed = supportedRows.map((row, i) => {
  const instance = instancesOf(row, matchers)![0]!;
  return { row, ...witnessOf(instance, i) };
});
const WITNESS_SOURCE = HEAD + witnessed.map((w) => w.text).join('');

const callOffsets = (() => {
  let base = HEAD.length;
  return witnessed.map((w) => {
    const offset = base + w.text.indexOf(w.call);
    base += w.text.length;
    return offset;
  });
})();

describe('the form of a call is the one the compiler selects', () => {
  const analysis = compileTsSource(WITNESS_SOURCE);
  const editor = open(WITNESS_SOURCE);
  const typeAt = (start: number, length: number): string => {
    const found = analysis.expressions.find((x) => x.start === start && x.length === length);
    return found === undefined ? '<none>' : spellShaderType(found.type);
  };

  it('reads each witness of a SUPPORTED row with no error in either half', () => {
    expect(analysis.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(
      editor.service.getDiagnostics('a.shade.ts').filter((d) => d.severity === 'error'),
    ).toEqual([]);
    expect(witnessed.length).toBeGreaterThanOrEqual(160);
  });

  it('shows the row, its parameter names and the compiler types, for every SUPPORTED row', () => {
    const wrong: string[] = [];
    witnessed.forEach((w, i) => {
      const offset = callOffsets[i]!;
      const inner = w.call.slice(w.call.indexOf('(') + 1, -1);
      const names = inner === '' ? [] : inner.split(', ');
      let cursor = offset + w.row.name.length + 1;
      const argTypes = names.map((name) => {
        const start = cursor;
        cursor += name.length + 2;
        return analysis.expressions.find((x) => x.start === start && x.length === name.length)
          ?.type;
      });
      const callType = analysis.expressions.find(
        (x) => x.start === offset && x.length === w.call.length,
      )?.type;
      if (argTypes.some((t) => t === undefined) || callType === undefined) {
        wrong.push(`${w.call}: the compiler recorded no type`);
        return;
      }
      const resolved = resolveBuiltinRow(w.row.name, argTypes as never);
      if (resolved === undefined || resolved.row !== w.row) {
        wrong.push(`${w.call}: another row`);
        return;
      }
      const parameters = resolved.params.map(
        (t, j) => `${paramName(w.row, j)}: ${spellShaderType(t)}`,
      );
      const expected = `function ${w.row.name}(${parameters.join(', ')}): ${w.row.ret === '' ? 'void' : typeAt(offset, w.call.length)}`;
      const line = firstLineOf(editor.hover(offset));
      if (line !== expected) wrong.push(`${line} != ${expected}`);
      if (EMULATION.test(line)) wrong.push(`emulation in ${line}`);
    });
    expect(wrong).toEqual([]);
  }, 120_000);

  it('gives the lane literal of subgroupBroadcast the type the compiler gives it', () => {
    const at = witnessed.findIndex((w) => w.row.name === 'subgroupBroadcast');
    expect(firstLineOf(editor.hover(callOffsets[at]!))).toMatch(
      /^function subgroupBroadcast\(value: \w+, sourceLaneIndex: u32\): \w+$/,
    );
  });
});

describe('the fallbacks of Resolution', () => {
  const lineAt = (source: string, needle: string): string => {
    const editor = open(source);
    return firstLineOf(editor.hover(source.indexOf(needle)));
  };

  it('reads a call that the compiler refused through the Checker, with each argument as a TypeShade type', () => {
    const source = `"use typeshade"\nexport function f(a: vec3): f32 {\n  return dot(a, 1.)\n}\n`;
    const halves = bothRefuse(
      source,
      'TS8036',
      "dot takes arguments of one type; the first is vec3, this one f32. Splat the scalar to the vector's size: vec3(x).",
    );
    expect(firstLineOf(halves.hover('dot(a'))).toBe('function dot(a: vec3, b: f32): f32');
  });

  it('shows the line away from a call where a call has no one type', () => {
    const source = `"use typeshade"\nfunction g(x) { return abs(x); }\nexport function a(v: f32): f32 { return g(v); }\nexport function b(v: i32): i32 { return g(v); }\n`;
    expect(lineAt(source, 'abs(x')).toBe('function abs(x: vec2): vec2 (+1 overload)');
  });

  it('reads an emulated double from the ambient declaration the Checker resolved', () => {
    const halves = bothTake(
      `"use typeshade"\nexport function f(a: vec3f64, b: vec3f64, t: f32): vec3f64 {\n  return mix(a, b, t)\n}\n`,
    );
    expect(firstLineOf(halves.hover('mix(a'))).toBe(
      'function mix(a: vec3f64, b: vec3f64, t: f32): vec3f64',
    );
  });

  it('gives a written number beside doubles the type that the compiler gives it (Rule 5.2)', () => {
    const halves = bothTake(
      `"use typeshade"\nexport function f(a: vec3f64, b: vec3f64): vec3f64 {\n  return mix(a, b, 0.5)\n}\n`,
    );
    expect(firstLineOf(halves.hover('mix(a'))).toBe(
      'function mix(a: vec3f64, b: vec3f64, t: f64): vec3f64',
    );
  });

  it('shows the form that the added scalar broadcast of min names', () => {
    const halves = bothTake(
      `"use typeshade"\nexport function f(a: vec3, b: f32): vec3 {\n  return min(a, b)\n}\n`,
    );
    expect(firstLineOf(halves.hover('min(a'))).toBe('function min(a: vec3, b: f32): vec3');
  });

  it('shows f32 where every numeric argument is a literal, as the compiler chose', () => {
    const halves = bothTake(
      `"use typeshade"\nexport function f(): f32 {\n  return clamp(0.5, 0., 1.)\n}\n`,
    );
    expect(firstLineOf(halves.hover('clamp(0'))).toBe(
      'function clamp(x: f32, low: f32, high: f32): f32',
    );
  });

  it('gives a literal the type that the row binds it to', () => {
    const halves = bothTake(
      `"use typeshade"\ndeclare const c: storage<atomic<u32>, "read_write">;\n@compute([1, 1, 1]) export function cs(): void {\n  atomicAdd(c, 1)\n}\n`,
    );
    expect(firstLineOf(halves.hover('atomicAdd('))).toBe(
      'function atomicAdd(location: atomic<u32>, value: u32): u32',
    );
  });

  it('keeps the type argument that the author wrote', () => {
    const vec = bothTake(
      `"use typeshade"\nexport function f(): vec3u {\n  return vec3<u32>(1, 2, 3)\n}\n`,
    );
    expect(firstLineOf(vec.hover('vec3<u32>'))).toBe(
      'function vec3<u32>(x: u32, y: u32, z: u32): vec3u',
    );
    const cast = bothTake(
      `"use typeshade"\nexport function f(x: f32): u32 {\n  return bitcast<u32>(x)\n}\n`,
    );
    expect(firstLineOf(cast.hover('bitcast<'))).toBe('function bitcast<u32>(e: f32): u32');
  });

  it('reads a texture call and a conversion from their ambient declarations', () => {
    const texture = bothTake(
      `"use typeshade"\ndeclare const t: texture_2d<f32>;\ndeclare const s: sampler;\n@fragment export function fs(uv: location<0, vec2>): vec4 {\n  return textureSample(t, s, uv)\n}\n`,
    );
    expect(firstLineOf(texture.hover('textureSample('))).toBe(
      'function textureSample(texture: texture_2d<f32>, sampler: sampler, coords: vec2): vec4',
    );
    const cast = bothTake(
      `"use typeshade"\nexport function f(x: i32): f32 {\n  return f32(x)\n}\n`,
    );
    expect(firstLineOf(cast.hover('f32(x'))).toBe('function f32(value: i32): f32');
  });
});

describe('away from a call the hover shows the first form and a count of the others', () => {
  const names = Object.keys(FUNCTION_DOCS);
  const members = Object.keys(MATH_MEMBER_DOCS);
  const lines = [
    '"use typeshade";',
    ...names.map((n, i) => `const v${String(i)} = ${n};`),
    ...members.map((n, i) => `const m${String(i)} = Math.${n};`),
  ];
  const source = `${lines.join('\n')}\n`;
  const editor = open(source);
  const awayLine = (name: string): string => {
    const at = names.indexOf(name);
    const offset =
      source.indexOf(`const v${String(at)} = ${name};`) + `const v${String(at)} = `.length;
    return firstLineOf(editor.hover(offset));
  };
  const memberLine = (name: string): string => {
    const at = members.indexOf(name);
    const offset =
      source.indexOf(`const m${String(at)} = Math.${name};`) +
      `const m${String(at)} = Math.`.length;
    return firstLineOf(editor.hover(offset));
  };

  it('writes one form instantiated with the first admitted type, and no count for one form', () => {
    expect(awayLine('normalize')).toBe('function normalize(v: vec2): vec2');
    expect(awayLine('dot')).toBe('function dot(a: vec2, b: vec2): f32');
    expect(awayLine('clamp')).toBe(
      'function clamp(x: vec2, low: vec2, high: vec2): vec2 (+1 overload)',
    );
    expect(awayLine('mix')).toMatch(
      /^function mix\(a: vec2, b: vec2, t: f32\): vec2 \(\+\d+ overloads\)$/,
    );
  });

  it('keeps the name of a type parameter that counts elements', () => {
    expect(awayLine('fill')).toBe('function fill(value: T): array<T, N>');
    const source = '"use typeshade"\nexport function f(xs: array<f32, 3>): f32 { return xs[0]; }\n';
    expect(firstLineOf(bothTake(source).hover('array<f32'))).toBe(
      'function array(...values: readonly T[]): array<T, N>',
    );
  });

  it('writes a Math member and a constant as the owner reads them', () => {
    expect(memberLine('sin')).toBe('(method) Math.sin(x: f32): f32');
    expect(memberLine('atan')).toBe('(method) Math.atan(x: f32): f32 (+1 overload)');
    expect(memberLine('PI')).toBe('(property) Math.PI: f32');
  });

  it('shows no emulation in the signature line of any documented name', () => {
    const leaks = [
      ...names.map((n) => [n, awayLine(n)] as const),
      ...members.map((n) => [`Math.${n}`, memberLine(n)] as const),
    ].filter(([, line]) => EMULATION.test(line) || /^function \w+</.test(line) || line === '');
    expect(leaks).toEqual([]);
  });
});
