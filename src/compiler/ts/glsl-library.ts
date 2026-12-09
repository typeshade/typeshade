import type { ModuleDecl } from '../../core/ir/nodes.js';
import { emitGlslFragment } from '../../core/backends/glsl.js';

export type GlslLibrary = { readonly library: string } | { readonly refusal: string };

const HEADER_PRECISION = /^precision \w+ (float|int);$/;

export function glslLibrary(m: ModuleDecl): GlslLibrary {
  const fragment = emitGlslFragment(m);
  if (fragment.preamble.some((line) => line.startsWith('#extension')))
    return {
      refusal:
        'the module needs an #extension directive, which must come before every other token of the ' +
        'host shader, so glsl.library is not given; paste the result of emitGlslFragment instead',
    };
  if (fragment.requires.length > 0)
    return {
      refusal:
        `the module needs host symbols (${fragment.requires.join(', ')}) that glsl.library does not ` +
        'list, so it is not given; read requires of emitGlslFragment instead',
    };
  const samplerLines = fragment.preamble.filter(
    (line) => line.startsWith('precision ') && !HEADER_PRECISION.test(line),
  );
  const text = samplerLines.map((line) => `${line}\n`).join('') + fragment.source;
  return { library: text.trim() === '' ? '' : text };
}
