import type { NamedExports } from 'typescript/ast';
import { isExportDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from './program/source-file.js';
import { describe, expect, it } from 'vitest';
import type { generateModuleJs } from '../../core/cpu-codegen.js';
import type { Pack } from '../../core/manifest.js';
import type { FaceExport } from './host-face-contracts.js';
import { moduleText } from './host-module.js';

const GEN = { decls: [], fns: [], constIds: new Map(), fallbacks: [] } as unknown as ReturnType<
  typeof generateModuleJs
>;

const PACK = { overrides: [] } as unknown as Pack;

const textOf = (name: string): string =>
  moduleText(
    'm',
    [{ kind: 'never', name, reason: 'why' } as FaceExport],
    GEN,
    'typeshade/runtime/internal',
    '',
    undefined,
    PACK,
    new Map(),
  ).code;

describe('the generated module', () => {
  it.each([['a b'], ['a }; globalThis.__X = 1; export { __ts_x0 as b'], ['']])(
    'is not written for the export name %j, which is no identifier',
    (name) => {
      expect(() => textOf(name)).toThrow();
    },
  );

  it.each([['g'], ['class'], ['$a_1']])('exports a name that is an identifier: %s', (name) => {
    const sf = parseSourceFile('m.mjs', textOf(name));
    const exported = sf.statements.filter(isExportDeclaration);
    expect(exported).toHaveLength(1);
    const clause = exported[0]!.exportClause as NamedExports;
    expect(clause.elements.map((e) => e.name.getText(sf))).toEqual([name]);
  });
});
