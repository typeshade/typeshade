import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import { forbiddenImports } from './forbidden-imports.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const climb = (levels: number, rest: string): string =>
  `import { r } from '${'../'.repeat(levels)}${rest}';`;

const CASES: readonly (readonly [string, string, string])[] = [
  ['up the order', 'src/core/x.ts', "import { c } from '../compiler/ts/compile.js';"],
  ['down the order', 'src/compiler/x.ts', "import type { M } from '../core/ir/nodes.js';"],
  [
    'same layer, same-named subdirectory',
    'src/core/passes/x.ts',
    "import { s } from '../debug/step.js';",
  ],
  [
    'another layer, from a subdirectory',
    'src/core/passes/x.ts',
    "import { s } from '../../debug/step.js';",
  ],
  ['a deeper file, up', 'src/rhi/a/b/c/x.ts', climb(4, 'runtime/x.js')],
  ['a deeper file, down', 'src/rhi/a/b/c/x.ts', climb(4, 'core/x.js')],
  ['a deeper file, one level short', 'src/rhi/a/b/c/x.ts', climb(3, 'runtime/x.js')],
  ['export from', 'src/core/x.ts', "export { c } from '../compiler/x.js';"],
  ['export all', 'src/core/x.ts', "export * from '../compiler/x.js';"],
  ['import type', 'src/core/x.ts', "import type { C } from '../compiler/x.js';"],
  ['a directory that is no layer', 'src/core/x.ts', "import { t } from '../testing/x.js';"],
  ['a file directly in src', 'src/core/x.ts', "import { i } from '../index.js';"],
  ['a test file', 'src/core/x.test.ts', "import { c } from '../compiler/x.js';"],
];

describe('the lint rule and the layer policy test report the same imports', () => {
  const eslint = new ESLint({ cwd: ROOT });

  async function lintReports(path: string, line: string): Promise<boolean> {
    const [result] = await eslint.lintText(`${line}\nexport {};\n`, { filePath: `${ROOT}${path}` });
    return result!.messages.some((message) => message.ruleId === 'no-restricted-imports');
  }

  const policyReports = (path: string, line: string): boolean =>
    !path.endsWith('.test.ts') && forbiddenImports(path.slice('src/'.length), line).length > 0;

  it.each(CASES)(
    '%s',
    async (_name, path, line) => {
      expect(await lintReports(path, line)).toBe(policyReports(path, line));
    },
    30_000,
  );

  it('says the repair, and names the layers that the layer may import', async () => {
    const [result] = await eslint.lintText("export { c } from '../rhi/x.js';\n", {
      filePath: `${ROOT}src/runtime/x.ts`,
    });
    const found = result!.messages.filter((message) => message.ruleId === 'no-restricted-imports');
    expect(found).toHaveLength(0);
    const [bad] = await eslint.lintText("export { c } from '../cli/x.js';\n", {
      filePath: `${ROOT}src/runtime/x.ts`,
    });
    const message = bad!.messages.find((entry) => entry.ruleId === 'no-restricted-imports')!;
    expect(message.line).toBe(1);
    expect(message.message).toContain('scripts/code-shape/layer-order.json');
    expect(message.message).toContain('`runtime` may import `core`, `rhi`');
    expect(message.message).toContain('into the lower layer');
  }, 30_000);
});
