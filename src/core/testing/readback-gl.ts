import type { GlComputeProgram } from '../passes/gl-compute.js';

export interface HeadRecord {
  readonly pc: number;
  readonly count?: number;
  readonly keys?: readonly number[];
  readonly request?: readonly [number, number, number];
}

export interface ReadbackOptions {
  readonly program: GlComputeProgram;
  readonly invocations: number;
  readonly record: (read: number, invocation: number) => HeadRecord;
  readonly maxLayers?: number;
  readonly memory?: (root: number) => Uint32Array;
}

export interface DrawEvent {
  readonly program: number;
  readonly first: number;
  readonly count: number;
  readonly uniforms: Readonly<Record<string, number>>;
  readonly attached: { readonly texture: number; readonly layer: number } | undefined;
  readonly units: Readonly<Record<number, number>>;
}

export interface ReadEvent {
  readonly texture: number;
  readonly layer: number;
  readonly x: number;
  readonly w: number;
  readonly h: number;
  readonly offset: number;
}

export interface ReadbackGl {
  readonly gl: WebGL2RenderingContext;
  readonly calls: unknown[][];
  readonly textures: object[];
  readonly programs: object[];
  readonly draws: DrawEvent[];
  readonly reads: ReadEvent[];
  readonly constants: (name: string) => number;
}

const RECORD_WORDS = 64;

export function readbackGl(o: ReadbackOptions): ReadbackGl {
  const p = o.program;
  const maxLayers = o.maxLayers ?? 256;
  const { layerRows: LH } = p.layout;
  const perChunk = LH * maxLayers;
  const chunkCount = Math.ceil(o.invocations / perChunk);
  const roots = p.roots.length;
  const calls: unknown[][] = [];
  const textures: object[] = [];
  const programs: object[] = [];
  const draws: DrawEvent[] = [];
  const reads: ReadEvent[] = [];
  const constants = new Map<string, number>([['NO_ERROR', 0]]);
  const constant = (name: string): number => {
    if (!constants.has(name)) constants.set(name, 0x10000 + constants.size);
    return constants.get(name)!;
  };
  const locations = new Map<object, { program: object; name: string }>();
  const uniforms = new Map<object, Record<string, number>>();
  const bound = new Map<number, object | undefined>();
  let unit = 0;
  let current: object | null = null;
  let readAt: { texture: object; layer: number } | undefined;
  let drawAt: { texture: object; layer: number } | undefined;
  let pending: ReadEvent[] = [];
  let headReads = 0;
  let headRead = 0;
  const recordWords = (invocation: number): Uint32Array => {
    const rec = o.record(headRead, invocation);
    const words = new Uint32Array(RECORD_WORDS);
    words[p.pcWord] = rec.pc;
    words[p.countWord] = rec.count ?? 0;
    rec.request?.forEach((v, k) => (words[p.requestAt + k] = v));
    rec.keys?.forEach((v, k) => (words[p.keysAt + k] = v));
    return words;
  };
  const fill = (out: Uint32Array): void => {
    const headFetch = pending.some(
      (r) => r.texture >= roots && r.texture < roots + chunkCount && r.x === 0,
    );
    if (headFetch) headRead = headReads++;
    for (const r of pending) {
      const t = r.texture;
      if (t >= roots) {
        const base = (t - roots) * perChunk;
        for (let row = 0; row < r.h; row++) {
          const words = recordWords(base + r.layer * LH + row);
          out.set(words.slice(r.x * 4, (r.x + r.w) * 4), r.offset + row * r.w * 4);
        }
      } else {
        const mem = o.memory?.(t) ?? new Uint32Array(0);
        for (let k = 0; k < r.w * r.h; k++)
          out[r.offset + k * 4] = mem[r.layer * r.w * r.h + k] ?? 0;
      }
    }
    pending = [];
  };
  const index = (object: object | undefined): number =>
    object === undefined ? -1 : textures.indexOf(object);
  const gl = new Proxy(
    {},
    {
      get(_, key) {
        if (typeof key !== 'string') return undefined;
        if (/^[A-Z0-9_]+$/.test(key)) return constant(key);
        return (...args: unknown[]) => {
          calls.push([key, ...args.map((a) => (a instanceof Uint32Array ? a.slice() : a))]);
          switch (key) {
            case 'isProgram':
            case 'getShaderParameter':
            case 'getProgramParameter':
              return true;
            case 'getError':
              return 0;
            case 'getParameter':
              return args[0] === constant('MAX_ARRAY_TEXTURE_LAYERS')
                ? maxLayers
                : args[0] === constant('MAX_VERTEX_TEXTURE_IMAGE_UNITS')
                  ? 16
                  : 256;
            case 'getUniformBlockIndex':
              return 0;
            case 'clientWaitSync':
              return constant('ALREADY_SIGNALED');
            case 'checkFramebufferStatus':
              return constant('FRAMEBUFFER_COMPLETE');
            case 'useProgram':
              current = args[0] as object | null;
              return undefined;
            case 'activeTexture':
              unit = (args[0] as number) - constant('TEXTURE0');
              return undefined;
            case 'bindTexture':
              bound.set(unit, args[1] as object | undefined);
              return undefined;
            case 'framebufferTextureLayer': {
              const at = { texture: args[2] as object, layer: args[4] as number };
              if (args[0] === constant('READ_FRAMEBUFFER')) readAt = at;
              else drawAt = at;
              return undefined;
            }
            case 'readPixels':
              pending.push({
                texture: textures.indexOf(readAt!.texture),
                layer: readAt!.layer,
                x: args[0] as number,
                w: args[2] as number,
                h: args[3] as number,
                offset: (args[6] as number) / 4,
              });
              reads.push(pending[pending.length - 1]!);
              return undefined;
            case 'getBufferSubData':
              fill(args[2] as Uint32Array);
              return undefined;
            case 'uniform1ui': {
              const at = locations.get(args[0] as object)!;
              const held = uniforms.get(at.program) ?? {};
              uniforms.set(at.program, { ...held, [at.name]: args[1] as number });
              return undefined;
            }
            case 'drawArrays':
              draws.push({
                program: programs.indexOf(current!),
                first: args[1] as number,
                count: args[2] as number,
                uniforms: { ...uniforms.get(current!) },
                attached:
                  drawAt === undefined
                    ? undefined
                    : { texture: index(drawAt.texture), layer: drawAt.layer },
                units: Object.fromEntries([...bound].map(([u, t]) => [u, index(t)])),
              });
              return undefined;
            case 'createTexture': {
              const texture = {};
              textures.push(texture);
              return texture;
            }
            case 'createProgram': {
              const program = {};
              programs.push(program);
              return program;
            }
            case 'getUniformLocation': {
              const location = {};
              locations.set(location, { program: args[0] as object, name: args[1] as string });
              return location;
            }
          }
          if (/^(create|fenceSync)/.test(key)) return {};
          return undefined;
        };
      },
    },
  ) as WebGL2RenderingContext;
  return { gl, calls, textures, programs, draws, reads, constants: constant };
}
