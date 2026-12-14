import type { CpuProgram } from '../cpu-program.js';
import type {
  RhiBindEntry,
  RhiBindGroup,
  RhiBindGroupLayout,
  RhiBindLayoutEntry,
  RhiSampler,
  RhiSamplerDesc,
  RhiShaderModule,
  RhiTextureView,
  RhiTextureViewDesc,
} from '../rhi.js';
import type { CpuTexture } from './canvas.js';

export class CpuView implements RhiTextureView {
  readonly __rhi = 'view';
  readonly baseMipLevel: number;
  readonly mipLevelCount: number;
  constructor(
    readonly texture: CpuTexture,
    desc: RhiTextureViewDesc = {},
  ) {
    this.baseMipLevel = desc.baseMipLevel ?? 0;
    this.mipLevelCount = desc.mipLevelCount ?? texture.mipLevelCount - this.baseMipLevel;
  }

  target(): CpuTexture {
    return this.texture.levelTarget(this);
  }
}

export class CpuSampler implements RhiSampler {
  readonly __rhi = 'sampler';
  readonly lodMinClamp: number;
  readonly lodMaxClamp: number;
  constructor(readonly desc: RhiSamplerDesc) {
    this.lodMinClamp = desc.lodMinClamp ?? 0;
    this.lodMaxClamp = desc.lodMaxClamp ?? 32;
  }
}

export class CpuModule implements RhiShaderModule {
  readonly __rhi = 'module';
  constructor(readonly program: CpuProgram) {}
}

export class CpuBindLayout implements RhiBindGroupLayout {
  readonly __rhi = 'bindlayout';
  constructor(readonly entries: readonly RhiBindLayoutEntry[]) {}
}

export class CpuBindGroup implements RhiBindGroup {
  readonly __rhi = 'bindgroup';
  constructor(
    readonly layout: CpuBindLayout,
    readonly entries: readonly RhiBindEntry[],
  ) {}
}
