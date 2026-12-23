import { GlProgramImpl } from './gl/program.js';

// Implements: Rule 11.11

import { keptContext } from '../core/gl-lost-context.js';
import { deviceInfo, type DeviceInfo } from '../core/device-info.js';
import type { RhiDevice, RhiSampler } from '../rhi/rhi.js';
import { webgl2Device } from '../rhi/webgl2.js';
import { type Pack, type PackBindings } from '../core/manifest-types.js';
import { checkManifest, type Program } from './program.js';
import type { Sampler, SamplerSource, Texture, TextureOptions } from './resources.js';
import type { Frame, LoadOptions, PassTargets, RenderPass, ProgramRuntime } from './runtime.js';
import { GlDrawing } from './gl-draw/drawing.js';
import { GlSamplerImpl } from './gl-draw/sampler.js';
import { GlTextureImpl } from './gl-draw/texture.js';
import { recordPass } from './gl-draw/record-pass.js';
import { LiveSet } from './runtime/live-set.js';
import { GlFrameImpl } from './gl/frame.js';

export class GlRuntimeImpl implements ProgramRuntime<WebGL2RenderingContext> {
  readonly info: DeviceInfo;
  readonly tier = 'webgl2';
  readonly limits: Readonly<Record<string, number>> = Object.freeze({});

  readonly rhi: RhiDevice;
  readonly drawing: GlDrawing;
  #nearest: RhiSampler | undefined;
  readonly #kept: () => boolean;
  readonly #textures = new LiveSet<GlTextureImpl>();

  constructor(gl: WebGL2RenderingContext) {
    this.rhi = webgl2Device(gl);
    this.#kept = keptContext(gl);
    this.drawing = new GlDrawing(this.rhi);
    this.info = deviceInfo('webgl2', gl);
  }

  get device(): WebGL2RenderingContext {
    return this.rhi.native as WebGL2RenderingContext;
  }

  // Why: WebGL2 takes a texture of integers as complete only with a nearest, clamped sampler.
  get nearest(): RhiSampler {
    return (this.#nearest ??= this.rhi.createSampler({
      magFilter: 'nearest',
      minFilter: 'nearest',
      mipmapFilter: 'nearest',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      addressModeW: 'clamp-to-edge',
    }));
  }

  load<E extends PackBindings>(program: Pack<E>, options: LoadOptions = {}): Program<E> {
    checkManifest(program);
    if (options.console === true)
      throw new TypeError(
        'load({ console: true }): recording console calls is not supported yet on the WebGL2 tier of the program runtime (Rule 11.9).',
      );
    return new GlProgramImpl(this, program) as unknown as Program<E>;
  }

  texture(options: TextureOptions | object): Texture {
    return new GlTextureImpl(this.drawing, options, this.#textures.track);
  }

  sampler(options?: SamplerSource): Sampler {
    return new GlSamplerImpl(this.rhi, options);
  }

  frame(): Frame {
    return new GlFrameImpl(this.drawing, this.#kept);
  }

  runPass(targets: PassTargets, record: (pass: RenderPass) => void): Promise<void> {
    return recordPass(this.drawing, targets, record)();
  }

  async runFrame(record: (frame: Frame) => void): Promise<void> {
    const frame = new GlFrameImpl(this.drawing, this.#kept);
    record(frame);
    await frame.runNow();
  }

  submit(): ReturnType<Frame['submit']> {
    return Promise.reject(
      new TypeError(
        'submit(...encoders): a WebGL2 device has no command encoders; submit a frame, device.frame().submit().',
      ),
    );
  }

  destroy(): void {
    for (const t of this.#textures.live()) t.destroy();
  }
}
