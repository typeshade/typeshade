import { describe, expect, it } from 'bun:test';
import { checkEntryCall } from './host-compute.js';
import {
  Misfit,
  byteSize,
  pack,
  packed,
  readInto,
  type ComputeEntry,
  type EntryBinding,
  type Layout,
} from './host-entry.js';

const F32: Layout = { k: 's', t: 'f32' };
const VEC3: Layout = { k: 'v', n: 3, t: 'f32' };
const UVEC2: Layout = { k: 'v', n: 2, t: 'u32' };
const MAT2: Layout = { k: 'm', c: 2, r: 2, cs: 8 };

const PARTICLE: Layout = {
  k: 'o',
  sz: 32,
  f: [
    ['pos', 0, VEC3],
    ['vel', 16, VEC3],
    ['life', 28, F32],
  ],
};
const PARTICLES: Layout = { k: 'a', n: null, st: 32, e: PARTICLE };

const NESTED: Layout = {
  k: 'o',
  sz: 48,
  f: [
    ['ids', 0, UVEC2],
    ['m', 8, MAT2],
    ['pair', 24, { k: 'a', n: 2, st: 8, e: { k: 'o', sz: 8, f: [['life', 0, F32]] } }],
  ],
};
const NESTEDS: Layout = { k: 'a', n: null, st: 48, e: NESTED };

function particle(i: number): Record<string, unknown> {
  return { pos: [i, i + 1, i + 2], vel: [i / 2, i / 4, i / 8], life: i % 5 };
}

function particles(count: number): Record<string, unknown>[] {
  return Array.from({ length: count }, (_, i) => particle(i));
}

function nested(i: number): Record<string, unknown> {
  return { ids: [i, i + 1], m: [1, 2, 3, 4], pair: [{ life: i }, { life: i + 1 }] };
}

function refusal(layout: Layout, v: unknown, path = ''): { path: string; problem: string } {
  const size = Math.max(4, layout.k === 'a' ? layout.st * (Array.isArray(v) ? v.length : 1) : 64);
  try {
    pack(new DataView(new ArrayBuffer(size)), 0, layout, v, path);
  } catch (err) {
    if (!(err instanceof Misfit)) throw err;
    return { path: err.path, problem: err.problem };
  }
  throw new Error('the value was taken');
}

function entry(layout: Layout, s: string): ComputeEntry {
  const xs: EntryBinding = {
    name: 'xs',
    group: 0,
    binding: 0,
    space: 'storage',
    writes: false,
    layout,
    s,
  };
  return {
    name: 'k',
    fn: 'k',
    wgsl: '',
    wg: [1, 1, 1],
    params: [],
    bindings: [xs],
    workgroupZero: {},
  };
}

function entryMessage(layout: Layout, xs: unknown): string | undefined {
  try {
    checkEntryCall(entry(layout, 'array<P>'), 2, { xs }, 1);
    return undefined;
  } catch (err) {
    return (err as Error).message;
  }
}

describe('a refusal inside a struct array names the element and the field that misfit', () => {
  it('a lane of a vector field of the third element', () => {
    const xs = particles(4);
    (xs[2]!.vel as unknown[])[1] = 'x';
    expect(refusal(PARTICLES, xs)).toEqual({ path: '[2].vel[1]', problem: 'got the string "x"' });
  });

  it('a missing field of the third element', () => {
    const xs = particles(4);
    delete xs[2]!.life;
    expect(refusal(PARTICLES, xs)).toEqual({ path: '[2].life', problem: 'the field is missing' });
  });

  it('an element that is no object, and an element that is an array', () => {
    const xs: unknown[] = particles(4);
    xs[3] = 5;
    expect(refusal(PARTICLES, xs)).toEqual({ path: '[3]', problem: 'got number 5' });
    xs[3] = [1, 2];
    expect(refusal(PARTICLES, xs)).toEqual({ path: '[3]', problem: 'got an array of length 2' });
  });

  it('a vector field of the wrong length, and a scalar field that is no number', () => {
    const xs = particles(4);
    xs[1]!.pos = [1, 2];
    expect(refusal(PARTICLES, xs)).toEqual({
      path: '[1].pos',
      problem: 'got an array of length 2',
    });
    xs[1]!.pos = [1, 2, 3];
    xs[0]!.life = null;
    expect(refusal(PARTICLES, xs)).toEqual({ path: '[0].life', problem: 'got null' });
  });

  it('the first refusal in element order wins', () => {
    const xs = particles(4);
    xs[3]!.life = 'late';
    (xs[1]!.pos as unknown[])[2] = undefined;
    expect(refusal(PARTICLES, xs)).toEqual({
      path: '[1].pos[2]',
      problem: 'got undefined undefined',
    });
  });

  it('a lane of an integer vector, a matrix lane, and a fixed array of structs', () => {
    const xs = [nested(0), nested(1), nested(2)];
    (xs[1]!.ids as unknown[])[0] = -1;
    expect(refusal(NESTEDS, xs)).toEqual({
      path: '[1].ids[0]',
      problem: 'got -1, which is not a whole number in the u32 range',
    });
    xs[1]!.ids = [0, 1];
    (xs[2]!.m as unknown[])[3] = 'q';
    expect(refusal(NESTEDS, xs)).toEqual({ path: '[2].m[3]', problem: 'got the string "q"' });
    xs[2]!.m = [1, 2, 3, 4];
    xs[0]!.pair = [{ life: 1 }, {}];
    expect(refusal(NESTEDS, xs)).toEqual({
      path: '[0].pair[1].life',
      problem: 'the field is missing',
    });
    xs[0]!.pair = [{ life: 1 }, { life: 2 }, { life: 3 }];
    expect(refusal(NESTEDS, xs)).toEqual({ path: '[0].pair', problem: 'got an array of length 3' });
  });

  it('a path given to pack is the prefix of the path of the refusal', () => {
    const xs = particles(4);
    (xs[2]!.vel as unknown[])[1] = 'x';
    expect(refusal(PARTICLES, xs, 'p')).toEqual({
      path: 'p[2].vel[1]',
      problem: 'got the string "x"',
    });
    expect(refusal(F32, 'x', 'q')).toEqual({ path: 'q', problem: 'got the string "x"' });
    expect(refusal(VEC3, [1, 'x', 3], 'v')).toEqual({
      path: 'v[1]',
      problem: 'got the string "x"',
    });
  });

  it('an error that is no Misfit leaves pack as it is', () => {
    const boom = new Error('boom');
    const xs = particles(3);
    Object.defineProperty(xs[1], 'life', {
      get() {
        throw boom;
      },
      enumerable: true,
    });
    expect(() => pack(new DataView(new ArrayBuffer(96)), 0, PARTICLES, xs, 'p')).toThrow(boom);
  });

  it('packed and the check of an entry call carry the same path into the message', () => {
    const xs = particles(4);
    (xs[2]!.vel as unknown[])[1] = 'x';
    const message = 'k(): binding "xs" (array<P>): at [2].vel[1], got the string "x".';
    expect(entryMessage(PARTICLES, xs)).toBe(message);
    expect(() =>
      packed(
        {
          name: 'xs',
          group: 0,
          binding: 0,
          space: 'storage',
          writes: false,
          layout: PARTICLES,
          s: '',
        },
        xs,
      ),
    ).toThrow(Misfit);
    delete xs[2]!.vel;
    expect(entryMessage(PARTICLES, xs)).toBe(
      'k(): binding "xs" (array<P>): at [2].vel, the field is missing.',
    );
    expect(entryMessage(PARTICLES, particles(4))).toBeUndefined();
  });
});

describe('a struct array that is taken packs to the bytes of its layout and reads back', () => {
  it('writes each field at its offset and reads the same values back', () => {
    const xs = particles(5);
    const binding: EntryBinding = {
      name: 'xs',
      group: 0,
      binding: 0,
      space: 'storage',
      writes: true,
      layout: PARTICLES,
      s: '',
    };
    const bytes = packed(binding, xs);
    expect(bytes.byteLength).toBe(5 * 32);
    expect(byteSize(PARTICLES, xs, '')).toBe(5 * 32);
    const f = new Float32Array(bytes);
    xs.forEach((p, i) => {
      expect<unknown>([...f.subarray(i * 8, i * 8 + 3)]).toEqual(p.pos);
      expect<unknown>([...f.subarray(i * 8 + 4, i * 8 + 7)]).toEqual(p.vel);
      expect<unknown>(f[i * 8 + 7]).toBe(p.life);
    });
    const blank = Array.from({ length: 5 }, () => ({
      pos: undefined,
      vel: undefined,
      life: undefined,
    }));
    expect(readInto(new DataView(bytes), 0, PARTICLES, blank)).toEqual(xs);
    const existing: Record<string, unknown>[] = particles(5).map((p) => ({ ...p, life: -1 }));
    const kept = existing.map((p) => p.pos);
    readInto(new DataView(bytes), 0, PARTICLES, existing);
    expect(existing).toEqual(xs);
    existing.forEach((p, i) => expect(p.pos).toBe(kept[i]));
  });

  it('refuses an empty struct array before it packs anything', () => {
    expect(entryMessage(PARTICLES, [])).toBe(
      'k(): binding "xs" (array<P>): got an empty array, which WebGPU cannot bind.',
    );
  });
});
