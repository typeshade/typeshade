// Verifies: Rule 11.11.

import { describe, expect, expectTypeOf, it } from 'bun:test';
import { residentState } from '../core/resident.js';
import { array } from '../runtime.js';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import type { Pack } from '../core/manifest-types.js';
import { createDevice } from './device.js';
import type { Geometry } from './geometry.js';
import type { Buffer } from './resource.js';
import type { u32 } from './host-types.js';
import { fakeDevice } from './testing/fake-device.js';

const QUAD = `"use typeshade";
class Tint { c: vec4; }
declare const tint: uniform<Tint>;
declare const data: storage<array<u32>>;
@vertex export function vs(q: location<0, vec2>): builtin<"position"> {
  return vec4(q + vec2(f32(data[0]) * 0., 0.), 0., 1.);
}
@fragment export function fs(): vec4 { return tint.c; }
`;

const WRITES = `"use typeshade";
class Tint { c: vec4; }
declare const tint: uniform<Tint>;
declare const sink: storage<array<u32>, "read_write">;
@vertex export function vs(q: location<0, vec2>): builtin<"position"> { return vec4(q, 0., 1.); }
@fragment export function fs(): vec4 { sink[0] = 1; return tint.c; }
`;

const manifest = (source: string): Pack => {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return packModule(r.module, { console: false });
};

const labelOf = (device: object): string => (device as { label: string }).label;

const RED = { c: [1, 0, 0, 1] };
const vertices = new Float32Array([-1, -1, 3, -1, -1, 3]);

async function setup(source = QUAD) {
  const fake = fakeDevice();
  const device = await createDevice({ device: fake.device });
  const pipeline = await device.load(manifest(source)).render({
    targets: [{ format: 'rgba8unorm' }],
  });
  const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
  const other = await createDevice({ device: fakeDevice().device });
  const draw = async (geometry: object, bindings: object = {}) => {
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) =>
      p.draw(
        pipeline,
        {
          tint: RED,
          ...(source === WRITES
            ? { sink: device.array(new Uint32Array(1)) }
            : { data: device.array(new Uint32Array(1)) }),
          ...bindings,
        },
        {
          vertices,
          ...geometry,
        } as Geometry,
      ),
    );
    return await frame.submit();
  };
  return { fake, device, other, draw };
}

describe('the shape refusals of an indirect draw (proposal 0185)', () => {
  it.each(['count', 'instances', 'firstVertex', 'firstIndex', 'baseVertex', 'firstInstance'])(
    'refuses indirect with %s',
    async (key) => {
      const { device, draw, fake } = await setup();
      const indirect = device.array(new Uint32Array(5));
      await expect(draw({ indirect, [key]: 1 })).rejects.toThrow(
        new TypeError(
          `the geometry gives indirect and ${key}. An indirect draw reads its counts from the record.`,
        ),
      );
      expect(fake.commands).not.toContain('setPipeline');
      await expect(draw({ indirect })).resolves.toBeDefined();
    },
  );

  it('refuses an indirect that is no Buffer<u32>', async () => {
    const { device, draw, fake } = await setup();
    await expect(draw({ indirect: [1, 3, 0, 0] })).rejects.toThrow(
      new TypeError('geometry.indirect takes a Buffer<u32>. Got an array of length 4.'),
    );
    await expect(draw({ indirect: device.array(new Float32Array(4)) })).rejects.toThrow(
      /^geometry.indirect takes a Buffer<u32>. Got a Buffer of /,
    );
    expect(fake.commands).not.toContain('setPipeline');
    await expect(draw({ indirect: device.array(new Uint32Array(4)) })).resolves.toBeDefined();
  });

  it('refuses a Buffer of another owner, with the labels of both', async () => {
    const { device, other, draw } = await setup();
    const theirs = other.array(new Uint32Array(4));
    await expect(draw({ indirect: theirs })).rejects.toThrow(
      new TypeError(
        `geometry.indirect belongs to ${labelOf(other)}, and a draw of ${labelOf(device)} takes the Buffers of ${labelOf(device)}.`,
      ),
    );
    await expect(draw({ indirect: array(new Uint32Array(4)) })).rejects.toThrow(
      new TypeError(
        `geometry.indirect belongs to the default owner (array()), and a draw of ${labelOf(device)} takes the Buffers of ${labelOf(device)}.`,
      ),
    );
    await expect(draw({ indirect: device.array(new Uint32Array(4)) })).resolves.toBeDefined();
  });

  it('refuses a disposed Buffer', async () => {
    const { device, draw } = await setup();
    const indirect = device.array(new Uint32Array(4));
    indirect.dispose();
    await expect(draw({ indirect })).rejects.toThrow(
      new TypeError('geometry.indirect: this Buffer was disposed; make a new one with array().'),
    );
  });

  it.each([-1, 1.5, '1', Number.NaN])('refuses the offset %s', async (offset) => {
    const { device, draw } = await setup();
    const indirect = device.array(new Uint32Array(8));
    await expect(draw({ indirect, offset })).rejects.toThrow(
      /^geometry.offset takes a whole number of elements. Got /,
    );
    await expect(draw({ indirect, offset: 4 })).resolves.toBeDefined();
  });

  it('refuses a record that passes the end, 4 elements and 5 with indices', async () => {
    const { device, draw } = await setup();
    const indirect = device.array(new Uint32Array(8));
    await expect(draw({ indirect, offset: 5 })).rejects.toThrow(
      new TypeError('geometry.offset 5: the record takes 4 elements, and the Buffer has 8.'),
    );
    await expect(draw({ indirect, offset: 4 })).resolves.toBeDefined();
    const indices = new Uint16Array(3);
    await expect(draw({ indirect, indices, offset: 4 })).rejects.toThrow(
      new TypeError('geometry.offset 4: the record takes 5 elements, and the Buffer has 8.'),
    );
    await expect(draw({ indirect, indices, offset: 3 })).resolves.toBeDefined();
  });

  it('refuses a record Buffer that the same draw can write as storage', async () => {
    const { device, draw, fake } = await setup(WRITES);
    const indirect = device.array(new Uint32Array(4));
    await expect(draw({ indirect }, { sink: indirect })).rejects.toThrow(
      new TypeError(
        'geometry.indirect is also binding "sink". WebGPU cannot read a record from a buffer that the same draw binds as storage, so pass another Buffer.',
      ),
    );
    expect(fake.commands).not.toContain('setPipeline');
    await expect(
      draw({ indirect }, { sink: device.array(new Uint32Array(1)) }),
    ).resolves.toBeDefined();
  });

  it('draws a record that the same draw binds as read-only storage', async () => {
    const { device, draw, fake } = await setup();
    const indirect = device.array(new Uint32Array(4));
    await expect(draw({ indirect }, { data: indirect })).resolves.toBeDefined();
    expect(fake.drawCalls).toEqual([['drawIndirect', 0]]);
  });

  it('takes an open Buffer<number> and fixes its element as u32', async () => {
    const { device, draw, fake } = await setup();
    const indirect = device.array([3, 1, 0, 0]);
    await expect(draw({ indirect })).resolves.toBeDefined();
    expect(fake.drawCalls).toEqual([['drawIndirect', 0]]);
    expect(residentState(indirect)!.fixed?.kind).toBe('u32');
  });
});

describe('the type of Geometry', () => {
  const buffer = null as unknown as Buffer<u32>;
  it('takes indirect or count, and refuses the mix', () => {
    const indirect: Geometry = { indirect: buffer };
    const direct: Geometry = { count: 3 };
    // @ts-expect-error count and indirect do not mix
    const a: Geometry = { count: 3, indirect: buffer };
    // @ts-expect-error instances and indirect do not mix
    const b: Geometry = { instances: 2, indirect: buffer };
    // @ts-expect-error firstVertex and indirect do not mix
    const c: Geometry = { firstVertex: 1, indirect: buffer };
    // @ts-expect-error a direct draw takes no offset
    const d: Geometry = { count: 3, offset: 1 };
    expect([indirect, direct, a, b, c, d]).toHaveLength(6);
    expectTypeOf<Geometry['indirect']>().toEqualTypeOf<Buffer<u32> | undefined>();
  });
});
