import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { forbiddenImports } from './forbidden-imports.js';
import { layerLintZones } from './layer-lint.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const climb = (levels: number, rest: string): string =>
  `import { r } from '${'../'.repeat(levels)}${rest}';`;

const CASES: readonly (readonly [string, string, string])[] = [
  ['up the order', 'src/core/x.ts', "import { c } from '../compiler/ts/compile.js';"],
  ['down the order', 'src/compiler/ts/x.ts', "import type { M } from '../../core/ir/nodes.js';"],
  [
    'same layer, same-named subdirectory',
    'src/core/passes/x.ts',
    "import { s } from '../debug/dispatch.js';",
  ],
  [
    'another layer, from a subdirectory',
    'src/core/passes/x.ts',
    "import { s } from '../../debug/session.js';",
  ],
  ['a deeper file, up', 'src/rhi/a/b/c/x.ts', climb(4, 'runtime/chunk.js')],
  ['a deeper file, down', 'src/rhi/a/b/c/x.ts', climb(4, 'core/backend.js')],
  ['a deeper file, one level short', 'src/rhi/a/b/c/x.ts', climb(3, 'runtime/chunk.js')],
  ['export from', 'src/core/x.ts', "export { c } from '../compiler/ts/compile.js';"],
  ['export all', 'src/core/x.ts', "export * from '../compiler/ts/compile.js';"],
  ['import type', 'src/core/x.ts', "import type { C } from '../compiler/ts/compile.js';"],
  [
    'a directory that is no layer',
    'src/core/x.ts',
    "import { t } from '../testing/both-halves.js';",
  ],
  ['a file directly in src', 'src/core/x.ts', "import { i } from '../index.js';"],
  ['a test file', 'src/core/x.test.ts', "import { c } from '../compiler/ts/compile.js';"],
];

interface LintMessage {
  readonly ruleId: string;
  readonly line: number;
  readonly message: string;
}

function lintText(path: string, text: string): LintMessage[] {
  const { stdout } = spawnSync(
    'bun',
    ['lint', '--no-script', '--stdin', '--stdin-filename', path, '-f', 'json'],
    { cwd: ROOT, input: text, encoding: 'utf8' },
  );
  const [result] = JSON.parse(stdout) as { messages: LintMessage[] }[];
  return result!.messages;
}

const layerMessages = (path: string, text: string): LintMessage[] =>
  lintText(path, text).filter((message) => message.ruleId.endsWith('no-restricted-paths'));

describe('the lint rule and the layer policy test report the same imports', () => {
  const lintReports = (path: string, line: string): boolean =>
    layerMessages(path, `${line}\nexport {};\n`).length > 0;

  const policyReports = (path: string, line: string): boolean =>
    !path.endsWith('.test.ts') && forbiddenImports(path.slice('src/'.length), line).length > 0;

  it.each(CASES)(
    '%s',
    (_name, path, line) => {
      expect(lintReports(path, line)).toBe(policyReports(path, line));
    },
    30_000,
  );

  it.each(layerLintZones().map((zone) => zone.target.slice('./src/'.length)))(
    'reports a cross-layer import from %s',
    (layer) => {
      const messages = layerMessages(
        `src/${layer}/x.ts`,
        "import { b } from '../testing/both-halves.js';\nexport {};\n",
      );
      expect(messages).toHaveLength(1);
      expect(messages[0]!.message).toContain(`\`${layer}\` may import`);
    },
    30_000,
  );

  it('says the repair, and names the layers that the layer may import', () => {
    expect(
      layerMessages('src/runtime/x.ts', "export { c } from '../rhi/clear-value.js';\n"),
    ).toHaveLength(0);
    const [message] = layerMessages('src/runtime/x.ts', "export { c } from '../cli/bin.js';\n");
    expect(message!.line).toBe(1);
    expect(message!.message).toContain('scripts/code-shape/layer-order.json');
    expect(message!.message).toContain('`runtime` may import `core`, `rhi`');
    expect(message!.message).toContain('into the lower layer');
  }, 30_000);

  it('keeps the zones of bunfig.toml equal to layer-order.json', () => {
    const { stdout } = spawnSync(
      'bun',
      ['-e', 'console.log(JSON.stringify(Bun.TOML.parse(await Bun.file("bunfig.toml").text())))'],
      { cwd: ROOT, encoding: 'utf8' },
    );
    const config = JSON.parse(stdout) as {
      lint: {
        rules: Record<string, unknown>;
        overrides: { files: string[]; rules: Record<string, unknown> }[];
      };
    };
    expect(config.lint.rules['import/no-restricted-paths']).toEqual([
      'error',
      { zones: layerLintZones() },
    ]);
    expect(config.lint.overrides).toEqual([
      { files: ['**/*.test.ts'], rules: { 'import/no-restricted-paths': 'off' } },
    ]);
  });
});
