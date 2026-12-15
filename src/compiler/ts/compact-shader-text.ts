import { minifyShaderText } from '../../core/emit-minify.js';
import type { KernelFace } from '../../core/host-kernel.js';
import type { Pack } from '../../core/manifest.js';
import type { FaceExport } from './host-face-contracts.js';

export function compactText(text: string): string {
  return minifyShaderText(text, { numbers: false });
}

function wgslFields<T extends object>(part: T): T {
  const out: Record<string, unknown> = { ...(part as Record<string, unknown>) };
  for (const key of ['wgsl', 'wgslInteger', 'wgslSubgroup', 'wgslSubgroupInteger'] as const) {
    const text = out[key];
    if (typeof text === 'string') out[key] = compactText(text);
  }
  return out as T;
}

function kernelFace(face: KernelFace): KernelFace {
  const gpu = face.gpu;
  const gl = face.gl;
  return {
    ...face,
    ...(gpu === undefined
      ? {}
      : {
          gpu: {
            ...wgslFields(gpu),
            ...(gpu.projected !== undefined ? { projected: wgslFields(gpu.projected) } : {}),
            ...(gpu.held !== undefined ? { held: wgslFields(gpu.held) } : {}),
          },
        }),
    ...(gl === undefined
      ? {}
      : {
          gl: {
            loops: gl.loops.map((l) => ({
              ...l,
              glsl: typeof l.glsl === 'string' ? compactText(l.glsl) : l.glsl,
            })),
          },
        }),
  };
}

export function compactExport(e: FaceExport): FaceExport {
  if (e.kind === 'kernel') return { ...e, face: kernelFace(e.face) };
  if (e.kind === 'compute') {
    const gl = e.entry.gl;
    return gl === undefined
      ? e
      : { ...e, entry: { ...e.entry, gl: { ...gl, vertex: compactText(gl.vertex) } } };
  }
  if (e.kind === 'fragment') {
    const gl = e.entry.gl;
    return gl === undefined || typeof gl.frag !== 'string'
      ? e
      : { ...e, entry: { ...e.entry, gl: { ...gl, frag: compactText(gl.frag) } } };
  }
  return e;
}

export function compactPack<P extends Pack>(pack: P): P {
  const text = (x: { readonly wgsl: string }): { readonly wgsl: string } => ({
    ...x,
    wgsl: compactText(x.wgsl),
  });
  const each = <V extends object>(
    table: Readonly<Record<string, V>> | undefined,
    field: string,
  ): Record<string, V> | undefined =>
    table === undefined
      ? undefined
      : (Object.fromEntries(
          Object.entries(table).map(([k, v]) => [
            k,
            field in v ? { ...v, [field]: compactText((v as Record<string, string>)[field]!) } : v,
          ]),
        ) as Record<string, V>);
  const gl = pack.gl;
  const glsl = pack.glsl;
  const variants = pack.variants;
  const parts = {
    ...pack,
    wgsl: compactText(pack.wgsl),
    ...(glsl !== undefined
      ? { glsl: { vertex: compactText(glsl.vertex), fragment: compactText(glsl.fragment) } }
      : {}),
    ...(pack.console !== undefined ? { console: { ...pack.console, ...text(pack.console) } } : {}),
    ...(variants?.console !== undefined
      ? { variants: { ...variants, console: { ...variants.console, ...text(variants.console) } } }
      : {}),
    ...(gl === undefined
      ? {}
      : {
          gl: {
            ...gl,
            ...(gl.vertices !== undefined ? { vertices: each(gl.vertices, 'vertex') } : {}),
            ...(gl.draws !== undefined ? { draws: each(gl.draws, 'fragment') } : {}),
            ...(gl.computes !== undefined ? { computes: each(gl.computes, 'vertex') } : {}),
          },
        }),
  };
  return parts as P;
}
