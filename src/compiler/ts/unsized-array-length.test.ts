import { describe, expect, it } from 'bun:test';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { bothHalves } from '../../testing/both-halves.js';

const KERNEL = `"use typeshade";
declare const src: storage<array<f32>>;
declare const dst: storage<array<f32>, "read_write">;
@compute([64, 1, 1]) export function main_k(gid: builtin<"global_invocation_id">): void {
  if (gid.x >= u32(src.length)) { return; }
  dst[gid.x] = src[gid.x] * 2.;
}
`;

describe('#46 — a runtime-sized storage array reads its length from the buffer', () => {
  it('emits arrayLength(&src), never a folded 0', () => {
    const r = compileTsSource(KERNEL);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('arrayLength(&src)');
    expect(r.wgsl).not.toContain('>= 0u');
  });

  it('is a u32, so the guard needs no cast', () => {
    const r = compileTsSource(KERNEL.replace('u32(src.length)', 'src.length'));
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('if ((gid.x >= arrayLength(&src))) {');
  });

  it('bounds a for loop, emitted as arrayLength (Rule 7.5, #203)', () => {
    const r = compileTsSource(`"use typeshade";
declare const src: storage<array<f32>>;
declare const dst: storage<array<f32>, "read_write">;
@compute([64, 1, 1]) export function main_k(gid: builtin<"global_invocation_id">): void {
  for (let i: u32 = 0; i < src.length; i++) { dst[gid.x] = dst[gid.x] + src[i]; }
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('let _licm0 = arrayLength(&src);');
    expect(r.wgsl).toContain('for (var i: u32 = 0u; (i < _licm0); i = (i + 1u)) {');
  });

  it('a storage array read WITHOUT .length still compiles and emits', () => {
    const r = compileTsSource(`"use typeshade";
declare const src: storage<array<f32>>;
declare const dst: storage<array<f32>, "read_write">;
@compute([64, 1, 1]) export function main_k(gid: builtin<"global_invocation_id">): void {
  dst[gid.x] = src[gid.x] * 2.;
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('dst[gid.x]');
  });
});

describe('#46 — the message tells each shape the truth about its own fix', () => {
  const messageFor = (src: string): string => {
    const errors = compileTsSource(src).diagnostics.filter((d) => d.category === 'error');
    const mine = errors.filter((d) => d.code === TS_CODES.UNSIZED_ARRAY_LENGTH);
    expect(
      mine,
      `expected one ${TS_CODES.UNSIZED_ARRAY_LENGTH}, got: ${errors.map((d) => `${d.code ?? '—'} ${d.message}`).join(' | ')}`,
    ).toHaveLength(1);
    const halves = bothHalves(src);
    expect(halves.editor).toContain(
      `typeshade ${TS_CODES.UNSIZED_ARRAY_LENGTH}: ${mine[0]!.message}`,
    );
    return mine[0]!.message;
  };

  it('a field of a storage binding reads its length too — the root is what decides', () => {
    const r = compileTsSource(`"use typeshade";
class Buf { n: u32; xs: array<f32>; }
declare const b: storage<Buf>;
@fragment export function fs(): vec4 { return vec4(f32(b.xs.length), 0., 0., 1.); }
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('arrayLength(&b.xs)');
  });

  it('a local that copies the binding denotes the binding', () => {
    const r = compileTsSource(`"use typeshade";
declare const src: storage<array<f32>>;
@fragment export function fs(): vec4 {
  const a = src;
  const c = a;
  return vec4(f32(c.length), 0., 0., 1.);
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('arrayLength(&src)');
  });

  const declarationRefusal = (src: string): string => {
    const errors = compileTsSource(src).diagnostics.filter((d) => d.category === 'error');
    expect(errors).toHaveLength(1);
    const halves = bothHalves(src);
    expect(halves.editor).toContain(`typeshade ${errors[0]!.code}: ${errors[0]!.message}`);
    return `${errors[0]!.code} ${errors[0]!.message}`;
  };

  it('a local array with no N is told to give it a size', () => {
    const m = declarationRefusal(`"use typeshade";
@fragment export function fs(): vec4 {
  const xs = array<f32>(1., 2., 3.);
  return vec4(f32(xs.length), 0., 0., 1.);
}
`);
    expect(m).toMatch(/^TS8099 .*Give the array a size: array<f32, 3>\.$/);
    expect(m).not.toContain('arrayLength');
  });

  it('a uniform array is told to give it a size, NOT about arrayLength', () => {
    const src = `"use typeshade";
declare const u: uniform<array<f32>>;
@fragment export function fs(): vec4 { return vec4(f32(u.length), 0., 0., 1.); }
`;
    const m = messageFor(src);
    expect(m).toContain('array<f32, 3>');
    expect(m).not.toContain('arrayLength');
    const d = compileTsSource(src).diagnostics.find(
      (x) => x.code === TS_CODES.UNSIZED_ARRAY_LENGTH,
    );
    expect(d).toBeDefined();
    expect(src.slice(d!.start, d!.start + d!.length)).toBe('u.length');
  });

  it('a parameter is told to give it a size', () => {
    const m = declarationRefusal(`"use typeshade";
function n(xs: array<f32>): i32 { return xs.length; }
`);
    expect(m).toMatch(/^TS8020 .*Give it a size, array<f32, N>/);
    expect(m).not.toContain('arrayLength');
  });
});

describe('#46 — a sized array keeps the compile-time length it always had', () => {
  it('a fixed-size array literal', () => {
    const r = compileTsSource(`"use typeshade";
@fragment export function fs(): vec4 {
  const xs: array<f32, 4> = [1., 2., 3., 4.];
  return vec4(f32(xs.length), 0., 0., 1.);
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('vec4<f32>(4.0, 0.0, 0.0, 1.0)');
  });

  it('a sized storage binding keeps its length', () => {
    const r = compileTsSource(`"use typeshade";
declare const src: storage<array<f32, 8>>;
declare const dst: storage<array<f32, 8>, "read_write">;
@compute([64, 1, 1]) export function main_k(gid: builtin<"global_invocation_id">): void {
  if (gid.x >= u32(src.length)) { return; }
  dst[gid.x] = src[gid.x] * 2.;
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('>= 8u');
    expect(r.wgsl).not.toContain('arrayLength');
  });
});
