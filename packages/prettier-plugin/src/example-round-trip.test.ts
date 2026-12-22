import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { compile } from '../../../src/compiler/ts/compile.js';
import { createTypeshadeLanguageService } from '../../../src/language-service/service.js';
import { ALL_CASES } from './cases.js';
import { commentTexts, decoratorCount, typeshadeFormatter } from './testing.js';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');

function typeshadeFiles(): string[] {
  const tracked = execFileSync('git', ['ls-files', '*.ts'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((path) => path.length > 0);
  return tracked.filter(
    (path) =>
      path.endsWith('.shade.ts') ||
      (path.startsWith('examples/') &&
        /^\s*(?:\/\/[^\n]*\n\s*)*["']use typeshade["']/.test(
          readFileSync(join(ROOT, path), 'utf8'),
        )),
  );
}

function readDocument(fileName: string): string | undefined {
  try {
    return readFileSync(fileName, 'utf8');
  } catch {
    return undefined;
  }
}

const service = createTypeshadeLanguageService({ readDocument });

function layoutFree(message: string): string {
  return message.replace(/,(\s*[\])}])/g, '$1').replace(/\s+/g, '');
}
let version = 0;

function readings(fileName: string, source: string) {
  const result = compile(source, { fileName, readDocument });
  service.openDocument(fileName, source, ++version);
  return {
    wgsl: result.wgsl,
    compiler: result.diagnostics.map((d) => `${d.category} ${d.code}: ${layoutFree(d.message)}`),
    editor: service
      .getDiagnostics(fileName)
      .map((d) => `${d.source} ${String(d.code)}: ${layoutFree(d.message)}`),
  };
}

async function formatsAndKeeps(fileName: string, source: string): Promise<string> {
  const formatted = await typeshadeFormatter.format(source, { filepath: fileName });
  expect(await typeshadeFormatter.format(formatted, { filepath: fileName })).toBe(formatted);
  expect(decoratorCount(formatted)).toBe(decoratorCount(source));
  expect(commentTexts(formatted)).toEqual(commentTexts(source));
  return formatted;
}

async function roundTrip(fileName: string, source: string) {
  const formatted = await formatsAndKeeps(fileName, source);
  const before = readings(fileName, source);
  const after = readings(fileName, formatted);
  expect(after).toEqual(before);
  return before;
}

describe('a formatted "use typeshade" file reads the same to compile() and to the editor', () => {
  const files = typeshadeFiles();

  it('finds the tracked shader files', () => {
    expect(files.length).toBeGreaterThan(200);
    expect(files.some((path) => path.startsWith('examples/'))).toBe(true);
  });

  for (const path of files) {
    const underExamples = path.startsWith('examples/');
    it(`${path}${underExamples ? '' : ' (formatting only)'}`, async () => {
      const fileName = join(ROOT, path);
      const source = readFileSync(fileName, 'utf8');
      if (underExamples) await roundTrip(fileName, source);
      else await formatsAndKeeps(fileName, source);
    });
  }

  for (const c of ALL_CASES) {
    it(`the case "${c.name}"`, async () => {
      await roundTrip(join(ROOT, 'case.shade.ts'), `"use typeshade";\n${c.input}`);
    });
  }

  it('a refused form stays refused with the same diagnostics: @vertex()', async () => {
    const before = await roundTrip(
      join(ROOT, 'refused.shade.ts'),
      '"use typeshade";\n@vertex() export function vs(): vec4 { return vec4(0, 0, 0, 1) }',
    );
    expect(before.compiler.join('\n')).toContain('TS8028');
    expect(before.editor.join('\n')).toContain('TS8028');
  });
});
