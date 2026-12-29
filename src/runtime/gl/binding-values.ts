import { describe, byteSize, pack, type Layout } from '../../core/host-entry.js';
import type { Pack, PackBinding } from '../../core/manifest-types.js';
import type { RhiDevice, RhiSampler } from '../../rhi/rhi.js';
import type { ResidentArrayState } from '../../core/resident.js';
import { GlTextureImpl } from '../gl-draw/texture.js';
import { oneMip } from '../../core/one-mip.js';
import { TextureViewImpl, foreignView } from '../texture-view.js';
import { levelSize } from '../../core/texture-target.js';
import type { GlDrawing } from '../gl-draw/drawing.js';

export type Given =
  | { readonly kind: 'words'; readonly words: Uint32Array; readonly inPlace?: true }
  | { readonly kind: 'uniform'; readonly value: unknown }
  | {
      readonly kind: 'texture';
      readonly texture: object;
      readonly levels: number;
      readonly range?: { readonly base: number; readonly count: number };
    }
  | {
      readonly kind: 'storage';
      readonly texture: object;
      readonly width: number;
      readonly height: number;
      readonly layers: number;
      readonly level: number;
      readonly levels: number;
    }
  | { readonly kind: 'sampler'; readonly sampler: object; readonly handle: RhiSampler }
  | {
      readonly kind: 'resident';
      readonly state: ResidentArrayState;
      readonly layout: Layout;
      readonly writes: boolean;
    };

export interface GlRuntimeParts {
  readonly rhi: RhiDevice;
  readonly drawing: GlDrawing;
  readonly nearest: RhiSampler;
  readonly device: WebGL2RenderingContext;
}

export interface GlPipelineOwner {
  readonly rt: GlRuntimeParts;
  readonly manifest: Pack;
}

const UNBOUND_STORAGE: Readonly<
  Record<NonNullable<PackBinding['resource']['textureDim']>, string | undefined>
> = {
  '2d': undefined,
  '2d-array':
    'is an array, and a Texture of the WebGL2 runtime is 2D or 3D: the WebGL2 tier binds a texture_storage_2d_array to no texture yet.',
  '3d': undefined,
  '2d-ms': undefined,
  cube: undefined,
  '1d': undefined,
  'cube-array': undefined,
};

export function storageOf(
  v: unknown,
  b: PackBinding,
  where: string,
  rhi?: RhiDevice,
): Extract<Given, { kind: 'storage' }> {
  const wanted = b.resource.textureDim ?? '2d';
  const unbound = UNBOUND_STORAGE[wanted];
  if (unbound !== undefined) throw new TypeError(`${where} ${unbound}`);
  foreignView(v, (t) => t instanceof GlTextureImpl && (rhi === undefined || t.rhi === rhi), where);
  const view = v instanceof TextureViewImpl ? v : undefined;
  const texture = view === undefined ? v : view.texture;
  if (!(texture instanceof GlTextureImpl))
    throw new TypeError(
      `${where} takes a Texture of the runtime, made with { format: '${b.resource.storageFormat ?? '?'}' }; got ${describe(v)}. A host's own texture is not supported yet on the WebGL2 tier (Rule 11.8); the dispatch needs the size that a Texture of the runtime carries.`,
    );
  if (texture.viewDimension !== wanted)
    throw new TypeError(
      `${where} takes a ${wanted} texture; this one is ${texture.viewDimension}.`,
    );
  if (texture.format !== b.resource.storageFormat)
    throw new TypeError(
      `${where} takes a ${b.resource.storageFormat ?? '?'} texture; this one is ${texture.format}.`,
    );
  const level = view?.baseMipLevel ?? 0;
  return oneMip(where, view ?? texture, {
    kind: 'storage',
    texture: texture.texture,
    width: levelSize(texture.width, level),
    height: levelSize(texture.height, level),
    layers: texture.depth,
    level,
    levels: texture.mipLevelCount,
  });
}

export function packWords(layout: Layout, v: unknown, name: string): Uint32Array {
  const bytes = new ArrayBuffer(Math.ceil(byteSize(layout, v, name) / 4) * 4);
  pack(new DataView(bytes), 0, layout, v, name);
  return new Uint32Array(bytes);
}
