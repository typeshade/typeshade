import { describe, expect, it } from 'bun:test';
import { webgl2Device } from './webgl2.js';
import { colourPass, fakeGl, pipelineOf, VERTEX } from './webgl2-fake-gl.js';

const EXTENSION = 'WEBGL_draw_instanced_base_vertex_base_instance';

function setup(options: { extension?: boolean; hostIndices?: readonly number[] } = {}) {
  const extensionCalls: unknown[][] = [];
  const hostIndices = options.hostIndices ?? [];
  const fake = fakeGl({
    extensions:
      options.extension === true
        ? {
            [EXTENSION]: {
              drawElementsInstancedBaseVertexBaseInstanceWEBGL: (...a: unknown[]) =>
                extensionCalls.push(a),
            },
          }
        : {},
    returns: {
      getBufferParameter: () => hostIndices.length * 2,
      getBufferSubData: (_target, offset, into) => {
        const from = (offset as number) / 2;
        (into as Uint16Array).set(hostIndices.slice(from, from + (into as Uint16Array).length));
      },
    },
  });
  return { ...fake, device: webgl2Device(fake.gl), extensionCalls };
}

const rebuilt = (uploads: readonly ArrayLike<number>[]): number[][] =>
  uploads.filter((u) => u.length > 0 && !(u instanceof Uint8Array)).map((u) => Array.from(u));

describe('a base vertex on the WebGL2 tier, with WEBGL_draw_instanced_base_vertex_base_instance', () => {
  it('passes the base vertex and a base instance of 0 to the extension call', async () => {
    const { device, extensionCalls, of, constant } = setup({ extension: true });
    const pipeline = await pipelineOf(device);
    const narrow = device.createBuffer({ size: 24, usage: ['index', 'copy-dst'] });
    const wide = device.createBuffer({ size: 48, usage: ['index', 'copy-dst'] });
    colourPass(device, {}, (p) => {
      p.setPipeline(pipeline);
      p.setIndexBuffer(narrow, 'uint16');
      p.drawIndexed(3, 2, 4, 7);
      p.setIndexBuffer(wide, 'uint32');
      p.drawIndexed(3, 1, 4, -5);
      p.drawIndexed(3, 1, 4, 0);
    });
    const triangles = constant('TRIANGLES');
    expect(extensionCalls).toEqual([
      [triangles, 3, constant('UNSIGNED_SHORT'), 8, 2, 7, 0],
      [triangles, 3, constant('UNSIGNED_INT'), 16, 1, -5, 0],
    ]);
    expect(of('drawElementsInstanced')).toEqual([
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,16,1)',
    ]);
  });

  it('lists the extension as a feature of the device', () => {
    expect(setup({ extension: true }).device.caps.hasFeature(EXTENSION)).toBe(true);
    expect(setup().device.caps.hasFeature(EXTENSION)).toBe(false);
  });

  it('does not refuse an index that the base vertex takes below 0, because the driver owns it', async () => {
    const { device, extensionCalls } = setup({ extension: true });
    const pipeline = await pipelineOf(device);
    const indices = device.createBuffer({ size: 6, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([0, 1, 2]));
    colourPass(device, {}, (p) => {
      p.setPipeline(pipeline);
      p.setIndexBuffer(indices, 'uint16');
      p.drawIndexed(3, 1, 0, -1);
    });
    expect(extensionCalls).toHaveLength(1);
  });
});

describe('a base vertex on the WebGL2 tier, without the extension', () => {
  it('draws a rebased copy of the host indices from its first byte', async () => {
    const { device, uploads, of } = setup();
    const pipeline = await pipelineOf(device);
    const indices = device.createBuffer({ size: 12, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([0, 1, 2, 2, 1, 3]));
    colourPass(device, {}, (p) => {
      p.setPipeline(pipeline);
      p.setIndexBuffer(indices, 'uint16');
      p.drawIndexed(3, 2, 3, 10);
    });
    expect(rebuilt(uploads)).toEqual([[12, 11, 13]]);
    expect(of('drawElementsInstanced')).toEqual([
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_SHORT,0,2)',
    ]);
  });

  it('builds the rebased copy again only when the slice, the base vertex or the bytes change', async () => {
    const { device, uploads } = setup();
    const pipeline = await pipelineOf(device);
    const indices = device.createBuffer({ size: 12, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([0, 1, 2, 2, 1, 3]));
    const draw = (first: number, base: number) =>
      colourPass(device, {}, (p) => {
        p.setPipeline(pipeline);
        p.setIndexBuffer(indices, 'uint16');
        p.drawIndexed(3, 1, first, base);
      });
    draw(0, 4);
    draw(0, 4);
    expect(rebuilt(uploads)).toEqual([[4, 5, 6]]);
    draw(0, 5);
    draw(3, 5);
    expect(rebuilt(uploads)).toEqual([
      [4, 5, 6],
      [5, 6, 7],
      [7, 6, 8],
    ]);
    device.writeBuffer(indices, 0, new Uint16Array([3, 3, 3, 3, 3, 3]));
    draw(3, 5);
    expect(rebuilt(uploads).at(-1)).toEqual([8, 8, 8]);
  });

  it('keeps one rebased copy for each base vertex of a packed buffer, and drops the oldest past 8', async () => {
    const { device, uploads } = setup();
    const pipeline = await pipelineOf(device);
    const indices = device.createBuffer({ size: 12, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([0, 1, 2, 2, 1, 3]));
    const draw = (base: number) =>
      colourPass(device, {}, (p) => {
        p.setPipeline(pipeline);
        p.setIndexBuffer(indices, 'uint16');
        p.drawIndexed(3, 1, 0, base);
      });
    for (const base of [4, 5, 4, 5, 4, 5]) draw(base);
    expect(rebuilt(uploads)).toEqual([
      [4, 5, 6],
      [5, 6, 7],
    ]);
    for (let base = 6; base < 13; base++) draw(base);
    expect(rebuilt(uploads)).toHaveLength(9);
    draw(5);
    expect(rebuilt(uploads)).toHaveLength(9);
    draw(4);
    expect(rebuilt(uploads)).toHaveLength(10);
  });

  it('widens a uint16 buffer whose rebased value reaches 65535, and moves the restart value with it', async () => {
    const { device, uploads, of } = setup();
    const pipeline = await pipelineOf(device);
    const indices = device.createBuffer({ size: 8, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([0, 1, 0xffff, 2]));
    colourPass(device, {}, (p) => {
      p.setPipeline(pipeline);
      p.setIndexBuffer(indices, 'uint16');
      p.drawIndexed(4, 1, 0, 65534);
    });
    expect(rebuilt(uploads)).toEqual([[65534, 65535, 0xffffffff, 65536]]);
    expect(of('drawElementsInstanced')).toEqual([
      'drawElementsInstanced(TRIANGLES,4,UNSIGNED_INT,0,1)',
    ]);
  });

  it('keeps a uint16 buffer narrow, and its restart value 65535, while the values stay below 65535', async () => {
    const { device, uploads, of } = setup();
    const pipeline = await pipelineOf(device);
    const indices = device.createBuffer({ size: 8, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([0, 1, 0xffff, 2]));
    colourPass(device, {}, (p) => {
      p.setPipeline(pipeline);
      p.setIndexBuffer(indices, 'uint16');
      p.drawIndexed(4, 1, 0, 3);
    });
    expect(rebuilt(uploads)).toEqual([[3, 4, 0xffff, 5]]);
    expect(of('drawElementsInstanced')).toEqual([
      'drawElementsInstanced(TRIANGLES,4,UNSIGNED_SHORT,0,1)',
    ]);
  });

  it('rebases a uint32 buffer and keeps its restart value', async () => {
    const { device, uploads, of } = setup();
    const pipeline = await pipelineOf(device);
    const indices = device.createBuffer({ size: 16, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint32Array([5, 6, 0xffffffff, 7]));
    colourPass(device, {}, (p) => {
      p.setPipeline(pipeline);
      p.setIndexBuffer(indices, 'uint32');
      p.drawIndexed(4, 1, 0, -5);
    });
    expect(rebuilt(uploads)).toEqual([[0, 1, 0xffffffff, 2]]);
    expect(of('drawElementsInstanced')).toEqual([
      'drawElementsInstanced(TRIANGLES,4,UNSIGNED_INT,0,1)',
    ]);
  });

  it("rebases a host's own index buffer after reading it back from the first index", async () => {
    const { device, uploads, calls } = setup({ hostIndices: [0, 1, 2, 2, 1, 3, 4, 5, 6] });
    const pipeline = await pipelineOf(device);
    class WebGLBuffer {}
    const scope = globalThis as { WebGLBuffer?: unknown };
    const before = scope.WebGLBuffer;
    scope.WebGLBuffer = WebGLBuffer;
    try {
      const indices = device.fromNative('buffer', new WebGLBuffer())!;
      colourPass(device, {}, (p) => {
        p.setPipeline(pipeline);
        p.setIndexBuffer(indices, 'uint16');
        p.drawIndexed(3, 1, 6, 100);
      });
    } finally {
      scope.WebGLBuffer = before;
    }
    expect(calls.filter((c) => c.startsWith('getBufferSubData('))).toEqual([
      'getBufferSubData(ELEMENT_ARRAY_BUFFER,12,[0,0,0])',
    ]);
    expect(rebuilt(uploads)).toEqual([[104, 105, 106]]);
  });

  it('refuses an index that the base vertex takes below 0, with its text, and draws nothing', async () => {
    const { device, of } = setup();
    const pipeline = await pipelineOf(device);
    const indices = device.createBuffer({ size: 6, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([2, 1, 3]));
    const draw = (base: number) => () =>
      colourPass(device, {}, (p) => {
        p.setPipeline(pipeline);
        p.setIndexBuffer(indices, 'uint16');
        p.drawIndexed(3, 1, 0, base);
      });
    expect(draw(-2)).toThrow(
      new TypeError('geometry.baseVertex -2 gives the index 1 a value below 0.'),
    );
    expect(of('drawElementsInstanced')).toEqual([]);
    expect(draw(-1)).not.toThrow();
    expect(of('drawElementsInstanced')).toHaveLength(1);
  });
});

describe('a refused base vertex leaves no vertex array bound', () => {
  const lastVertexArray = (calls: readonly string[]): string | undefined =>
    calls.filter((c) => c.startsWith('bindVertexArray(')).at(-1);

  it('refuses before the pipeline vertex array is bound, on the rebased path and the flat-input path', async () => {
    for (const vertex of [undefined, VERTEX('flat out float v;')]) {
      const { device, calls } = setup();
      const pipeline = await pipelineOf(device, vertex === undefined ? {} : { vertex });
      const indices = device.createBuffer({ size: 6, usage: ['index', 'copy-dst'] });
      device.writeBuffer(indices, 0, new Uint16Array([0, 1, 2]));
      expect(() =>
        colourPass(device, {}, (p) => {
          p.setPipeline(pipeline);
          p.setIndexBuffer(indices, 'uint16');
          p.drawIndexed(3, 1, 0, -1);
        }),
      ).toThrow('a value below 0');
      expect(lastVertexArray(calls)).toBeUndefined();
    }
  });
});

describe('a base vertex on the flat-input path of the WebGL2 tier', () => {
  const flat = VERTEX('flat out float v;');

  it('adds the base vertex to the indices that it turns, and refuses a value below 0', async () => {
    const { device, uploads, of } = setup();
    const pipeline = await pipelineOf(device, { vertex: flat });
    const indices = device.createBuffer({ size: 12, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([0, 1, 2, 2, 1, 3]));
    const draw = (first: number, base: number) => () =>
      colourPass(device, {}, (p) => {
        p.setPipeline(pipeline);
        p.setIndexBuffer(indices, 'uint16');
        p.drawIndexed(3, 1, first, base);
      });
    draw(3, 10)();
    draw(3, 10)();
    draw(3, 20)();
    expect(rebuilt(uploads)).toEqual([
      [11, 13, 12],
      [21, 23, 22],
    ]);
    expect(of('drawElementsInstanced')).toHaveLength(3);
    expect(draw(3, -2)).toThrow(
      new TypeError('geometry.baseVertex -2 gives the index 1 a value below 0.'),
    );
  });

  it('turns the indices with the base vertex also when the context has the extension and no provoking vertex', async () => {
    const { device, uploads, extensionCalls } = setup({ extension: true });
    const pipeline = await pipelineOf(device, { vertex: flat });
    const indices = device.createBuffer({ size: 6, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([0, 1, 2]));
    colourPass(device, {}, (p) => {
      p.setPipeline(pipeline);
      p.setIndexBuffer(indices, 'uint16');
      p.drawIndexed(3, 1, 0, 4);
    });
    expect(rebuilt(uploads)).toEqual([[5, 6, 4]]);
    expect(extensionCalls).toEqual([]);
  });
});
