import type { Pack, PackBindings } from '../../core/manifest-types.js';
import type { Frame, LoadOptions, ProgramRuntime } from '../runtime.js';
import { deviceOwners } from '../device-owners.js';
import { refuseUnknownLoadKey } from '../option-keys.js';
import type { CallOwner } from '../../core/owner.js';
import type { Program } from '../program.js';
import type { Sampler, SamplerOptions, Texture, TextureOptions } from '../resources.js';
import type { Tier } from '../../core/tiers.js';
import type { TierRuntime } from './runtimes.js';

type SubmitResult = Awaited<ReturnType<Frame['submit']>>;

const guarded = new WeakSet<object>();

export class FrameLayer {
  #runtime: ProgramRuntime | undefined;
  #disposed = false;
  readonly #submits = new Set<Promise<unknown>>();

  constructor(
    private readonly device: {
      readonly label: string;
      readonly owner: CallOwner;
      readonly tier: Tier;
    },
    private readonly tierRuntime: TierRuntime,
    private readonly refuse?: (what: string) => void,
  ) {}

  get runtime(): ProgramRuntime {
    if (this.#runtime === undefined) {
      this.#runtime = this.tierRuntime.make();
      const rhi = (this.#runtime as { rhi?: object }).rhi;
      if (rhi !== undefined) deviceOwners.set(rhi, this.device.owner);
    }
    return this.#runtime;
  }

  #usable(at: string): ProgramRuntime {
    if (this.#disposed)
      throw new TypeError(
        `${this.device.label}.${at}: this Device was disposed. Make a new one with createDevice().`,
      );
    this.refuse?.(`${this.device.label}.${at}`);
    return this.runtime;
  }

  load<E extends PackBindings>(program: Pack<E>, options?: LoadOptions): Program<E> {
    const runtime = this.#usable('load()');
    if (options !== undefined) {
      if (typeof options !== 'object' || options === null)
        throw new TypeError('device.load(): the second argument takes an object, { console }.');
      refuseUnknownLoadKey(options);
    }
    const loaded = runtime.load(program, options);
    this.#guard(loaded, ['compute', 'render'], 'a Program', (made) =>
      this.#guard(made, ['dispatch', 'draw'], 'a pipeline'),
    );
    return loaded;
  }

  memoryTexture(at: string, options: TextureOptions) {
    return this.tierRuntime.memoryTexture?.(at, this.device.tier, options);
  }

  texture(options: TextureOptions | object): Texture {
    return this.#usable('texture()').texture(options);
  }

  sampler(options?: SamplerOptions | object): Sampler {
    return this.#usable('sampler()').sampler(options);
  }

  frame(): Frame {
    const frame = this.#usable('frame()').frame();
    const submit = frame.submit.bind(frame);
    this.#guard(frame, ['dispatch', 'pass', 'generateMipmaps'], 'a Frame');
    frame.submit = () => this.#submit(submit, 'a Frame');
    return frame;
  }

  submit(...encoders: readonly object[]): Promise<SubmitResult> {
    try {
      const runtime = this.#usable('submit()');
      return this.#submit(() => runtime.submit(...encoders), 'submit()');
    } catch (error) {
      return Promise.reject(error);
    }
  }

  #submit(run: () => Promise<SubmitResult>, what: string): Promise<SubmitResult> {
    if (this.#disposed) return Promise.reject(this.#refusal(what));
    const submitted = run();
    this.#submits.add(submitted);
    const forget = (): void => void this.#submits.delete(submitted);
    submitted.then(forget, forget);
    return submitted;
  }

  #refusal(what: string): TypeError {
    return new TypeError(
      `${this.device.label}: ${what} was made by a Device that was disposed. Make a new one with createDevice().`,
    );
  }

  #guard(
    target: object,
    names: readonly string[],
    what: string,
    after?: (made: object) => void,
  ): void {
    if (guarded.has(target)) return;
    guarded.add(target);
    const slot = target as unknown as Record<string, (...args: unknown[]) => unknown>;
    for (const name of names.filter((n) => typeof slot[n] === 'function')) {
      const original = slot[name]!.bind(target);
      slot[name] = (...args) => {
        if (this.#disposed) throw this.#refusal(what);
        const result = original(...args);
        if (after !== undefined && result instanceof Promise)
          return result.then((m) => (after(m as object), m));
        return result;
      };
    }
  }

  close(): void {
    this.#disposed = true;
  }

  async release(): Promise<void> {
    await Promise.allSettled([...this.#submits]);
    this.#runtime?.destroy();
  }
}
