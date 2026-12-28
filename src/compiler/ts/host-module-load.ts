// Implements: Rule 11.10 (docs/language-design.md; traced in reqs/).
import { jsonLiteral } from '../../core/js-object-text.js';
import type { Pack } from '../../core/manifest.js';
import type { HostFace } from './host-face/contracts.js';
import { header } from './host-face-shared.js';
import type { ModuleExtras } from './host-module-extras.js';

const LEFT_OUT = ['glsl', 'gl'] as const;

export interface ManifestExport {
  readonly lines: readonly string[];
  readonly modules: Pick<HostFace, 'load' | 'loadGl'>;
}

export function manifestExport(
  stem: string,
  runtime: string,
  pack: Pack,
  { loadModule, loadGlModule }: ModuleExtras,
): ManifestExport {
  const fields = LEFT_OUT.filter((field) => pack[field] !== undefined);
  if (loadModule === undefined || loadGlModule === undefined || fields.length === 0)
    return { lines: [`export default ${jsonLiteral(pack)};`], modules: {} };
  const places = Object.fromEntries(fields.map((field) => [field, 0]));
  const whole = Object.fromEntries(fields.map((field) => [field, pack[field]]));
  const q = (text: string): string => JSON.stringify(text);
  const loadGl = pack.gl === undefined ? '' : `, () => import(${q(loadGlModule)})`;
  return {
    lines: [
      `import __ts_load from ${q(loadModule)};`,
      `export default /*#__PURE__*/ __ts_rt.wholeForm(__ts_load, ${jsonLiteral(whole)});`,
    ],
    modules: {
      load: [
        header(stem),
        `import * as __ts_rt from ${q(runtime)};`,
        `export default /*#__PURE__*/ __ts_rt.loadForm(${jsonLiteral({ ...pack, ...places })}, ${q(stem)}${loadGl});`,
        '',
      ].join('\n'),
      ...(pack.gl === undefined ? {} : { loadGl: `export default ${jsonLiteral(pack.gl)};\n` }),
    },
  };
}
