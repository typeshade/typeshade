import * as prettier35 from 'prettier-3-5';
import * as estree35 from 'prettier-3-5/plugins/estree';
import * as typescript35 from 'prettier-3-5/plugins/typescript';
import * as prettier from 'prettier';
import { describe, expect, it } from 'bun:test';
import { ALL_CASES } from './cases.js';
import { createPlugin, type PrettierParts } from './plugin.js';
import { formatterOf, typeshadeFormatter } from './testing.js';

const plugin35 = createPlugin({
  typescript: typescript35 as unknown as PrettierParts['typescript'],
  estree: estree35 as unknown as PrettierParts['estree'],
  builders: prettier35.doc.builders,
  addTrailingComment: (node, comment) => prettier35.util.addTrailingComment(node, comment),
});

const versions = [
  {
    name: `Prettier ${prettier35.version}, the lowest tested`,
    formatter: formatterOf(prettier35 as unknown as Pick<typeof prettier, 'format'>, plugin35, {
      parser: 'typeshade',
    }),
  },
  { name: `Prettier ${prettier.version}, the highest tested`, formatter: typeshadeFormatter },
];

describe('the plugin formats each case alike on the lowest and the highest Prettier 3 tested', () => {
  it('tests Prettier 3.5 and a later 3.x', () => {
    expect(prettier35.version).toMatch(/^3\.5\./);
    expect(prettier.version).toMatch(/^3\./);
    expect(prettier.version).not.toBe(prettier35.version);
  });

  it('Prettier 3.5 picks its own typescript parser for .shade.ts, so it needs the parser option', async () => {
    const info35 = await prettier35.getFileInfo('water.shade.ts', { plugins: [plugin35 as never] });
    const info = await prettier.getFileInfo('water.shade.ts', { plugins: [plugin35] });
    expect(info35.inferredParser).toBe('typescript');
    expect(info.inferredParser).toBe('typeshade');
  });

  for (const { name, formatter } of versions) {
    for (const c of ALL_CASES) {
      it(`${name}: ${c.name}`, async () => {
        const once = await formatter.format(c.input);
        expect(once).toBe(c.output);
        expect(await formatter.format(once)).toBe(once);
      });
    }
  }
});
