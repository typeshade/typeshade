import { minifyForTarget, minifyShaderText, type MinifyOptions } from './emit-minify.js';
import { lit } from './backends/wgsl/spelling.js';
import type { EmitPlugin } from './emit.js';
import type { FinishingPlugin } from './emit/plugins.js';
import { writeShortConstants } from './passes/inline-constants.js';

export function minifyPlugin(opts?: MinifyOptions): EmitPlugin {
  let target: string | undefined;
  const plugin: FinishingPlugin = {
    name: 'minify',
    finishIR: (m, site, plugins) => {
      target = site.target;
      return site.fragment
        ? m
        : writeShortConstants(m, {
            wgsl: site.target === 'wgsl',
            aliasedTypes: plugins.some((p) => p.name === 'alias-types'),
            literal: (value, type) => minifyShaderText(lit(value, type), opts).trim(),
          });
    },
    transformText: (code) => minifyForTarget(code, opts, target),
  };
  return plugin;
}
