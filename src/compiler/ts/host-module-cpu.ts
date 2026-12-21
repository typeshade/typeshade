import type { FormPart } from './host-face/cpu-split.js';
import { header } from './host-face-shared.js';

export function cpuModuleText(stem: string, runtime: string, form: FormPart): string {
  return [
    header(stem),
    `import * as __ts_rt from ${JSON.stringify(runtime)};`,
    'export default function ($) {',
    '__ts_rt.withFullTables($);',
    ...form.decls,
    `return {\n${form.fns.join(',\n')}\n};`,
    '}',
    '',
  ].join('\n');
}
