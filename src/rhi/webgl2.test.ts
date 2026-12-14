import { describe, expect, it } from 'vitest';
import type { RhiDevice, RhiRenderPass } from './rhi.js';
import { webgl2Device } from './webgl2.js';
import { firstVertexLast } from './webgl2/first-vertex-last.js';

const FIRST = 0x8e4d;
const LAST = 0x8e4e;
const PROVOKING = 0x8e4f;

function fakeGl(extension: boolean, hostIndices: readonly number[] = [], uniform = true) {
  const calls: string[] = [];
  const uploads: number[][] = [];
  const names = new Map<number, string>([[PROVOKING, 'PROVOKING_VERTEX_WEBGL']]);
  const values: Record<string, number> = {};
  let next = 0x4000;
  const valueOf = (name: string): number => {
    if (!(name in values)) {
      values[name] = next++;
      names.set(values[name], name);
    }
    return values[name];
  };
  let made = 0;
  let convention = LAST;
  const show = (v: unknown): string =>
    typeof v === 'number'
      ? (names.get(v) ?? String(v))
      : v !== null && typeof v === 'object' && '__name' in v
        ? (v as { __name: string }).__name
        : ArrayBuffer.isView(v)
          ? `[${Array.from(v as unknown as ArrayLike<number>).join(',')}]`
          : String(v);
  const host: Record<string, (...a: unknown[]) => unknown> = {
    getParameter: (p) => (p === PROVOKING ? convention : 4),
    getShaderParameter: () => true,
    getUniformLocation: (_p, name) => (uniform ? { __name: `location:${String(name)}` } : null),
    getProgramParameter: () => true,
    isProgram: () => true,
    createShader: () => ({ __name: 'shader' }),
    createProgram: () => ({ __name: 'program' }),
    createVertexArray: () => ({ __name: 'vao' }),
    createFramebuffer: () => ({ __name: 'fbo' }),
    createSampler: () => ({ __name: 'sampler' }),
    createTexture: () => ({ __name: 'texture' }),
    createBuffer: () => ({ __name: `buffer${String(made++)}` }),
    bufferData: (_target, data) => {
      if (ArrayBuffer.isView(data)) uploads.push(Array.from(data as unknown as ArrayLike<number>));
    },
    getBufferParameter: () => hostIndices.length * 2,
    getBufferSubData: (_target, offset, into) => {
      const from = (offset as number) / 2;
      (into as Uint16Array).set(hostIndices.slice(from, from + (into as Uint16Array).length));
    },
    getExtension: (name) =>
      extension && name === 'WEBGL_provoking_vertex'
        ? {
            FIRST_VERTEX_CONVENTION_WEBGL: FIRST,
            PROVOKING_VERTEX_WEBGL: PROVOKING,
            provokingVertexWEBGL: (mode: number) => {
              convention = mode;
              calls.push(`provokingVertexWEBGL(${mode === FIRST ? 'FIRST' : 'LAST'})`);
            },
          }
        : null,
  };
  const gl = new Proxy(
    {},
    {
      get: (_t, key) => {
        if (typeof key !== 'string') return undefined;
        if (key === 'drawingBufferWidth' || key === 'drawingBufferHeight') return 8;
        if (/^[A-Z][A-Z0-9_]*$/.test(key)) return valueOf(key);
        const fn = host[key] ?? (() => undefined);
        return (...a: unknown[]) => {
          calls.push(`${key}(${a.map(show).join(',')})`);
          return fn(...a);
        };
      },
    },
  ) as unknown as WebGL2RenderingContext;
  return { gl, calls, uploads, convention: () => convention };
}

const VERTEX = (varying: string, read: string): string => `#version 300 es
${varying}
void main() { gl_Position = vec4(0.0); v = ${read}; }
`;
const FRAGMENT = `#version 300 es
precision highp float;
layout(location = 0) out vec4 o;
void main() { o = vec4(1.0); }
`;

const pipelineOf = (device: RhiDevice, varying: string, topology = 'triangle-list', read = '1.0') =>
  device.createRenderPipeline({
    label: 'the pipeline of the test',
    layouts: [],
    module: device.createShaderModule(VERTEX(varying, read)),
    vertex: { entryPoint: 'main', buffers: [] },
    fragment: {
      entryPoint: 'main',
      targets: [{ format: 'rgba8unorm' }],
      module: device.createShaderModule(FRAGMENT),
    },
    primitive: { topology, cullMode: 'none', frontFace: 'ccw' },
    multisample: { count: 1, mask: 0xffffffff },
  });

function pass(device: RhiDevice, draws: (pass: RhiRenderPass) => void): void {
  const t = device.createTexture({ size: [8, 8, 1], format: 'rgba8unorm', usage: ['render'] });
  const p = device.createCommandEncoder().beginRenderPass({
    colorAttachments: [
      { view: device.createView(t), loadOp: 'load', storeOp: 'store', clearValue: [0, 0, 0, 0] },
    ],
  });
  draws(p);
  p.end();
}

const drawn = (calls: readonly string[]): string[] =>
  calls.filter((c) => /^(draw(Arrays|Elements)Instanced|provokingVertexWEBGL)\(/.test(c));

describe('firstVertexLast: the triangles of a draw, each with its first vertex last', () => {
  it('turns each triangle of a list round, and drops what makes no triangle', () => {
    expect([...firstVertexLast(6, false)]).toEqual([1, 2, 0, 4, 5, 3]);
    expect([...firstVertexLast(5, false)]).toEqual([1, 2, 0]);
    expect([...firstVertexLast(2, false)]).toEqual([]);
  });

  it('makes a list of a strip, an odd triangle wound as the strip winds it', () => {
    expect([...firstVertexLast(5, true)]).toEqual([1, 2, 0, 3, 2, 1, 3, 4, 2]);
    expect([...firstVertexLast(2, true)]).toEqual([]);
  });

  it('reads the indices of an index buffer', () => {
    expect([...firstVertexLast(6, false, [7, 8, 9, 9, 8, 4])]).toEqual([8, 9, 7, 8, 4, 9]);
    expect([...firstVertexLast(4, true, [7, 8, 9, 4])]).toEqual([8, 9, 7, 4, 9, 8]);
  });

  it('starts a new primitive at the restart index, as WebGL2 does', () => {
    expect([...firstVertexLast(7, true, [0, 1, 2, 0xffff, 3, 4, 5], 0xffff)]).toEqual([
      1, 2, 0, 4, 5, 3,
    ]);
    expect([...firstVertexLast(7, false, [0, 1, 0xffff, 3, 4, 5, 6], 0xffff)]).toEqual([4, 5, 3]);
  });
});

describe('a flat value on a context without WEBGL_provoking_vertex', () => {
  it('draws a list with no index buffer through indices that name each first vertex last', async () => {
    const { gl, calls, uploads } = fakeGl(false);
    const device = webgl2Device(gl);
    const pipeline = await pipelineOf(device, 'flat out float v;');
    pass(device, (p) => {
      p.setPipeline(pipeline);
      p.draw(6, 2);
      p.draw(3);
    });
    expect(drawn(calls)).toEqual([
      'drawElementsInstanced(TRIANGLES,6,UNSIGNED_INT,0,2)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,0,1)',
    ]);
    expect(uploads).toEqual([[1, 2, 0, 4, 5, 3]]);
  });

  it('draws a strip as the list of its triangles', async () => {
    const { gl, calls, uploads } = fakeGl(false);
    const device = webgl2Device(gl);
    const pipeline = await pipelineOf(device, 'flat out float v;', 'triangle-strip');
    pass(device, (p) => {
      p.setPipeline(pipeline);
      p.draw(4);
    });
    expect(drawn(calls)).toEqual(['drawElementsInstanced(TRIANGLES,6,UNSIGNED_INT,0,1)']);
    expect(uploads).toEqual([[1, 2, 0, 3, 2, 1]]);
  });

  it('draws an index buffer through its indices turned round, made again when it is written', async () => {
    const { gl, calls, uploads } = fakeGl(false);
    const device = webgl2Device(gl);
    const pipeline = await pipelineOf(device, 'flat out float v;');
    const indices = device.createBuffer({ size: 12, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([0, 1, 2, 2, 1, 3]));
    const draw = (): void =>
      pass(device, (p) => {
        p.setPipeline(pipeline);
        p.setIndexBuffer(indices, 'uint16');
        p.drawIndexed(6);
      });
    draw();
    draw();
    const turned = (): number[][] => uploads.filter((u) => u.length === 6);
    expect(turned()).toEqual([[1, 2, 0, 1, 3, 2]]);
    device.writeBuffer(indices, 0, new Uint16Array([3, 2, 1]));
    draw();
    expect(turned()).toEqual([
      [1, 2, 0, 1, 3, 2],
      [2, 1, 3, 1, 3, 2],
    ]);
    expect(drawn(calls)).toEqual(
      Array(3).fill('drawElementsInstanced(TRIANGLES,6,UNSIGNED_INT,0,1)'),
    );
  });

  it("reads a host's own index buffer back for each draw", async () => {
    const { gl, calls, uploads } = fakeGl(false, [0, 1, 2, 2, 1, 3]);
    const device = webgl2Device(gl);
    const pipeline = await pipelineOf(device, 'flat out float v;');
    class WebGLBuffer {}
    const scope = globalThis as { WebGLBuffer?: unknown };
    const before = scope.WebGLBuffer;
    scope.WebGLBuffer = WebGLBuffer;
    try {
      const indices = device.fromNative('buffer', new WebGLBuffer())!;
      pass(device, (p) => {
        p.setPipeline(pipeline);
        p.setIndexBuffer(indices, 'uint16');
        p.drawIndexed(6);
        p.drawIndexed(3);
      });
    } finally {
      scope.WebGLBuffer = before;
    }
    expect(uploads).toEqual([
      [1, 2, 0, 1, 3, 2],
      [1, 2, 0],
    ]);
    expect(drawn(calls)).toEqual([
      'drawElementsInstanced(TRIANGLES,6,UNSIGNED_INT,0,1)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,0,1)',
    ]);
  });

  it('draws a pipeline with no flat value, and a point list with one, as before', async () => {
    const { gl, calls, uploads } = fakeGl(false);
    const device = webgl2Device(gl);
    const smooth = await pipelineOf(device, 'out float v;');
    const points = await pipelineOf(device, 'flat out float v;', 'point-list');
    pass(device, (p) => {
      p.setPipeline(smooth);
      p.draw(3);
      p.setPipeline(points);
      p.draw(3);
    });
    expect(drawn(calls)).toEqual([
      'drawArraysInstanced(TRIANGLES,0,3,1)',
      'drawArraysInstanced(POINTS,0,3,1)',
    ]);
    expect(uploads).toEqual([]);
  });

  it('refuses a line pipeline with a flat value, and names the extension', async () => {
    const device = webgl2Device(fakeGl(false).gl);
    for (const topology of ['line-list', 'line-strip'])
      await expect(pipelineOf(device, 'flat out float v;', topology)).rejects.toThrow(
        new TypeError(
          `the pipeline of the test: a flat interstage value on a ${topology} is not supported yet on the WebGL2 tier without WEBGL_provoking_vertex (Rule 11.11), and this context lacks it. WebGPU takes a flat value from the first vertex of a line and GLSL ES 3.00 from the last, and a line turned round covers other pixels at its ends.`,
        ),
      );
    await expect(pipelineOf(device, 'out float v;', 'line-list')).resolves.toBeDefined();
    expect(device.caps.hasFeature('WEBGL_provoking_vertex')).toBe(false);
  });
});

describe('a flat value on a context with WEBGL_provoking_vertex', () => {
  it('sets the first vertex once for the pass, and gives the host its convention back', async () => {
    const { gl, calls, uploads, convention } = fakeGl(true);
    const device = webgl2Device(gl);
    const flat = await pipelineOf(device, 'flat out float v;');
    const lines = await pipelineOf(device, 'flat out float v;', 'line-list');
    pass(device, (p) => {
      p.setPipeline(flat);
      p.draw(6);
      p.setPipeline(lines);
      p.draw(4);
    });
    expect(drawn(calls)).toEqual([
      'provokingVertexWEBGL(FIRST)',
      'drawArraysInstanced(TRIANGLES,0,6,1)',
      'drawArraysInstanced(LINES,0,4,1)',
      'provokingVertexWEBGL(LAST)',
    ]);
    expect(calls.filter((c) => c === 'getParameter(PROVOKING_VERTEX_WEBGL)')).toHaveLength(1);
    expect(convention()).toBe(LAST);
    expect(uploads).toEqual([]);
    expect(device.caps.hasFeature('WEBGL_provoking_vertex')).toBe(true);
  });

  it('leaves the convention alone in a pass that draws no flat value', async () => {
    const { gl, calls } = fakeGl(true);
    const device = webgl2Device(gl);
    const smooth = await pipelineOf(device, 'out float v;');
    pass(device, (p) => {
      p.setPipeline(smooth);
      p.draw(3);
    });
    expect(drawn(calls)).toEqual(['drawArraysInstanced(TRIANGLES,0,3,1)']);
    expect(calls).not.toContain('getParameter(PROVOKING_VERTEX_WEBGL)');
  });
});

describe('the first vertex and the first index of a draw on WebGL2', () => {
  it('passes the first vertex to drawArraysInstanced, with or without WEBGL_provoking_vertex', async () => {
    for (const extension of [false, true]) {
      const { gl, calls } = fakeGl(extension);
      const device = webgl2Device(gl);
      const smooth = await pipelineOf(device, 'out float v;');
      pass(device, (p) => {
        p.setPipeline(smooth);
        p.draw(3, 2, 5);
        p.draw(3);
      });
      expect(drawn(calls)).toEqual([
        'drawArraysInstanced(TRIANGLES,5,3,2)',
        'drawArraysInstanced(TRIANGLES,0,3,1)',
      ]);
    }
  });

  it('passes the first index to drawElementsInstanced as a byte offset of the index width', async () => {
    const { gl, calls } = fakeGl(false);
    const device = webgl2Device(gl);
    const smooth = await pipelineOf(device, 'out float v;');
    const narrow = device.createBuffer({ size: 24, usage: ['index', 'copy-dst'] });
    const wide = device.createBuffer({ size: 48, usage: ['index', 'copy-dst'] });
    pass(device, (p) => {
      p.setPipeline(smooth);
      p.setIndexBuffer(narrow, 'uint16');
      p.drawIndexed(3, 2, 4);
      p.setIndexBuffer(wide, 'uint32');
      p.drawIndexed(3, 1, 4);
      p.drawIndexed(3);
    });
    expect(drawn(calls)).toEqual([
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_SHORT,8,2)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,16,1)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,0,1)',
    ]);
  });

  it('refuses a base vertex that is not 0, and draws nothing', async () => {
    const { gl, calls } = fakeGl(true);
    const device = webgl2Device(gl);
    const smooth = await pipelineOf(device, 'out float v;');
    const indices = device.createBuffer({ size: 12, usage: ['index', 'copy-dst'] });
    expect(() =>
      pass(device, (p) => {
        p.setPipeline(smooth);
        p.setIndexBuffer(indices, 'uint16');
        p.drawIndexed(3, 1, 0, 4);
      }),
    ).toThrow(
      new TypeError(
        'A draw with baseVertex 4 is not supported yet on the WebGL2 tier (Rule 11.11).',
      ),
    );
    expect(drawn(calls)).toEqual([]);
    pass(device, (p) => {
      p.setPipeline(smooth);
      p.setIndexBuffer(indices, 'uint16');
      p.drawIndexed(3, 1, 1, 0, 0);
    });
    expect(drawnWithUniform(calls)).toEqual([
      'uniform1ui(location:typeshade_first_instance,0)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_SHORT,2,1)',
    ]);
  });

  it('builds the flat-input indices of a list and a strip from the first vertex', async () => {
    const { gl, calls, uploads } = fakeGl(false);
    const device = webgl2Device(gl);
    const list = await pipelineOf(device, 'flat out float v;');
    const strip = await pipelineOf(device, 'flat out float v;', 'triangle-strip');
    pass(device, (p) => {
      p.setPipeline(list);
      p.draw(6, 1, 2);
      p.draw(3, 1, 2);
      p.draw(3);
      p.setPipeline(strip);
      p.draw(4, 1, 10);
    });
    expect(uploads).toEqual([
      [3, 4, 2, 6, 7, 5],
      [1, 2, 0],
      [11, 12, 10, 13, 12, 11],
    ]);
    expect(drawn(calls)).toEqual([
      'drawElementsInstanced(TRIANGLES,6,UNSIGNED_INT,0,1)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,0,1)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,0,1)',
      'drawElementsInstanced(TRIANGLES,6,UNSIGNED_INT,0,1)',
    ]);
  });

  it('turns the indices of a host copy from the first index, keyed by the first index', async () => {
    const { gl, calls, uploads } = fakeGl(false);
    const device = webgl2Device(gl);
    const pipeline = await pipelineOf(device, 'flat out float v;');
    const indices = device.createBuffer({ size: 18, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([0, 1, 2, 2, 1, 3, 4, 5, 6]));
    pass(device, (p) => {
      p.setPipeline(pipeline);
      p.setIndexBuffer(indices, 'uint16');
      p.drawIndexed(3, 1, 6);
      p.drawIndexed(3, 1, 6);
      p.drawIndexed(3, 1, 3);
      p.drawIndexed(6, 1, 6);
    });
    expect(uploads.filter((u) => u.length > 0 && u.length <= 6)).toEqual([
      [5, 6, 4],
      [1, 3, 2],
      [5, 6, 4],
    ]);
    expect(drawn(calls)).toEqual([
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,0,1)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,0,1)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,0,1)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,0,1)',
    ]);
  });

  it('draws nothing for a first index past the end of a host copy on the flat-input path', async () => {
    const { gl, calls } = fakeGl(false);
    const device = webgl2Device(gl);
    const pipeline = await pipelineOf(device, 'flat out float v;');
    const indices = device.createBuffer({ size: 18, usage: ['index', 'copy-dst'] });
    device.writeBuffer(indices, 0, new Uint16Array([0, 1, 2, 2, 1, 3, 4, 5, 6]));
    expect(() =>
      pass(device, (p) => {
        p.setPipeline(pipeline);
        p.setIndexBuffer(indices, 'uint16');
        p.drawIndexed(3, 1, 10);
      }),
    ).not.toThrow();
    expect(drawn(calls)).toEqual(['drawElementsInstanced(TRIANGLES,0,UNSIGNED_INT,0,1)']);
  });

  it("reads a host's own index buffer back from the first index", async () => {
    const { gl, calls, uploads } = fakeGl(false, [0, 1, 2, 2, 1, 3, 4, 5, 6]);
    const device = webgl2Device(gl);
    const pipeline = await pipelineOf(device, 'flat out float v;');
    class WebGLBuffer {}
    const scope = globalThis as { WebGLBuffer?: unknown };
    const before = scope.WebGLBuffer;
    scope.WebGLBuffer = WebGLBuffer;
    try {
      const indices = device.fromNative('buffer', new WebGLBuffer())!;
      pass(device, (p) => {
        p.setPipeline(pipeline);
        p.setIndexBuffer(indices, 'uint16');
        p.drawIndexed(3, 1, 3);
        p.drawIndexed(6, 1, 6);
      });
    } finally {
      scope.WebGLBuffer = before;
    }
    expect(calls.filter((c) => c.startsWith('getBufferSubData('))).toEqual([
      'getBufferSubData(ELEMENT_ARRAY_BUFFER,6,[0,0,0])',
      'getBufferSubData(ELEMENT_ARRAY_BUFFER,12,[0,0,0])',
    ]);
    expect(uploads).toEqual([
      [1, 3, 2],
      [5, 6, 4],
    ]);
  });

  it('draws the first vertex and the first index straight on a context with WEBGL_provoking_vertex', async () => {
    const { gl, calls } = fakeGl(true);
    const device = webgl2Device(gl);
    const flat = await pipelineOf(device, 'flat out float v;');
    const indices = device.createBuffer({ size: 24, usage: ['index', 'copy-dst'] });
    pass(device, (p) => {
      p.setPipeline(flat);
      p.draw(6, 1, 4);
      p.setIndexBuffer(indices, 'uint32');
      p.drawIndexed(3, 1, 2);
    });
    expect(drawn(calls)).toEqual([
      'provokingVertexWEBGL(FIRST)',
      'drawArraysInstanced(TRIANGLES,4,6,1)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,8,1)',
      'provokingVertexWEBGL(LAST)',
    ]);
  });
});

describe('the first instance of a draw on WebGL2', () => {
  const READ = 'float(gl_InstanceID)';
  const refusal = new TypeError(
    'not supported yet on the WebGL2 tier (Rule 11.11): the program of "the pipeline of the test" was built without the first-instance uniform.',
  );

  it('sets the first-instance uniform before each draw, 0 when the draw gives none', async () => {
    const { gl, calls } = fakeGl(false);
    const device = webgl2Device(gl);
    const reads = await pipelineOf(device, 'out float v;', 'triangle-list', READ);
    const indices = device.createBuffer({ size: 12, usage: ['index', 'copy-dst'] });
    pass(device, (p) => {
      p.setPipeline(reads);
      p.setIndexBuffer(indices, 'uint16');
      p.draw(3, 4, 0, 7);
      p.drawIndexed(3, 2, 0, 0, 9);
      p.draw(3);
    });
    expect(drawnWithUniform(calls)).toEqual([
      'uniform1ui(location:typeshade_first_instance,7)',
      'drawArraysInstanced(TRIANGLES,0,3,4)',
      'uniform1ui(location:typeshade_first_instance,9)',
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_SHORT,0,2)',
      'uniform1ui(location:typeshade_first_instance,0)',
      'drawArraysInstanced(TRIANGLES,0,3,1)',
    ]);
  });

  it('refuses a first instance that is not 0 when the program has no uniform, and draws nothing', async () => {
    const { gl, calls } = fakeGl(false, [], false);
    const device = webgl2Device(gl);
    const reads = await pipelineOf(device, 'out float v;', 'triangle-list', READ);
    const indices = device.createBuffer({ size: 12, usage: ['index', 'copy-dst'] });
    const draws: ((p: RhiRenderPass) => void)[] = [
      (p) => p.draw(3, 1, 0, 2),
      (p) => p.drawIndexed(3, 1, 0, 0, 3),
    ];
    for (const draw of draws)
      expect(() =>
        pass(device, (p) => {
          p.setPipeline(reads);
          p.setIndexBuffer(indices, 'uint16');
          draw(p);
        }),
      ).toThrow(refusal);
    expect(drawnWithUniform(calls)).toEqual([]);
    pass(device, (p) => {
      p.setPipeline(reads);
      p.draw(3, 1, 0, 0);
    });
    expect(drawnWithUniform(calls)).toEqual(['drawArraysInstanced(TRIANGLES,0,3,1)']);
  });

  it('ignores a first instance when the program declares the uniform and the linker left it inactive', async () => {
    const { gl, calls } = fakeGl(false, [], false);
    const device = webgl2Device(gl);
    const declared = await pipelineOf(
      device,
      'uniform highp uint typeshade_first_instance;\nout float v;',
      'triangle-list',
      READ,
    );
    pass(device, (p) => {
      p.setPipeline(declared);
      p.draw(3, 1, 0, 5);
    });
    expect(drawnWithUniform(calls)).toEqual(['drawArraysInstanced(TRIANGLES,0,3,1)']);
  });

  it('ignores a first instance when the program has no read of instance_index', async () => {
    const { gl, calls } = fakeGl(false, [], false);
    const device = webgl2Device(gl);
    const plain = await pipelineOf(device, 'out float v;');
    pass(device, (p) => {
      p.setPipeline(plain);
      p.draw(3, 1, 0, 5);
    });
    expect(drawnWithUniform(calls)).toEqual(['drawArraysInstanced(TRIANGLES,0,3,1)']);
  });
});

const drawnWithUniform = (calls: readonly string[]): string[] =>
  calls.filter((c) => /^(draw(Arrays|Elements)Instanced|uniform1ui)\(/.test(c));
