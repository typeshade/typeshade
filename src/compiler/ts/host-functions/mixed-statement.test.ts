// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { reflect } from '../../../core/reflect.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const D = '"use typeshade";\n';

const MIXED = 'declare const u: uniform<f32>, g: extern<f32>;';
const SPLIT = 'declare const u: uniform<f32>;\ndeclare const g: extern<f32>;';

const lib = (declarations: string): string =>
  `${D}${declarations}\nexport function a(): f32 { return u * g; }\n`;

const options = (declarations: string) => ({
  compile: { readDocument: () => lib(declarations) },
  allowedWarnings: ['Backend emit failed: the module needs host symbols'],
});

const main = (declarations: string, value: string, imports = 'a'): string =>
  `${D}import { ${imports} } from './l.shade.js';\n${declarations}\n` +
  `@fragment export function fs(q: location<0, f32>): location<0, vec4> { return vec4(${value}); }\n`;

const bindingClash =
  'Binding "u" is declared in both "a.shade.ts" and "l.shade.ts". A program is one module, ' +
  'and the host knows a binding by its name. To share it, declare it in one file and import ' +
  'it in the other; for two resources, rename one.';

describe('a statement that declares a binding beside a host global', () => {
  for (const [shape, declarations] of [
    ['in one statement', MIXED],
    ['in two statements', SPLIT],
  ] as const) {
    describe(shape, () => {
      it('refuses its binding beside a host global of another file', () => {
        bothRefuse(
          main('declare const u: extern<f32>;', 'u + a()'),
          'TS8023',
          '"u" is supplied by the host in "a.shade.ts", and "l.shade.ts" declares the binding ' +
            '"u": rename the binding.',
          options(declarations),
        );
      });

      it('refuses a second binding of its name and says nothing of the other names', () => {
        bothRefuse(
          main('declare const u: uniform<f32>, x: extern<f32>;', 'u * x + a()'),
          'TS8023',
          bindingClash,
          options(declarations),
        );
      });

      it('does not call a binding of the entry file a host symbol', () => {
        bothRefuse(
          main('declare const u: uniform<f32>;', 'u + b * c', 'u as b, g as c'),
          'TS8023',
          bindingClash,
          options(`export ${declarations.replaceAll('\n', '\nexport ')}`),
        );
      });
    });
  }

  it('gives the WGSL and the requirements of the two statements', () => {
    const source = main('', 'a()');
    const mixed = bothTake(source, options(MIXED)).result;
    const split = bothTake(source, options(SPLIT)).result;
    expect(mixed.wgsl).toBe(split.wgsl);
    expect(reflect(mixed.module)).toEqual(reflect(split.module));
    expect(reflect(mixed.module).requires.map((r) => r.wgsl)).toEqual(['g']);
  });

  it('keeps the host global of a statement whose binding the program already has', () => {
    const source = main('declare const u: uniform<f32>;', 'u + a()');
    const mixed = bothHalves(source, options(MIXED));
    const split = bothHalves(source, options(SPLIT));
    expect(mixed.compiler).toEqual(split.compiler);
    expect(mixed.editor).toEqual(split.editor);
  });
});
