import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import {
  callsCompile,
  type Corpus,
  parseRecords,
  type ProgramRecord,
  readRecords,
  RECORD_DIR,
  type Shader,
  shadersOf,
} from './test-shaders/corpus.js';
import { type Expected, expectedOf, judge, quiet } from './test-shaders/judge.js';
import { KNOWN, type KnownRefusal } from './test-shaders/known.js';
import { recordingModule } from './test-shaders/recording-module.js';
import { SHADER_RECORDER } from './run-tests.js';
import { testFiles } from './test-inventory.js';

const program = (test: string, wgsl: string, more: Partial<ProgramRecord> = {}): ProgramRecord => ({
  test,
  at: `${test}:7`,
  source: `"use typeshade"; // ${wgsl}`,
  wgsl,
  stages: [],
  ...more,
});
const corpusOf = (...programs: ProgramRecord[]) => ({
  ran: new Set(programs.map((p) => p.test)),
  programs,
});
const ok = { errors: [] };
const listed: KnownRefusal = {
  test: 'src/a.test.ts',
  by: 'tint',
  message: 'must be a reference',
  why: 'bug',
  reason: '#1',
};

describe('the recorder of the test shaders', () => {
  it('wraps the one export of compile.ts', () => {
    const text = readFileSync('src/compiler/ts/compile.ts', 'utf8');
    const wrapped = recordingModule(text);
    expect(wrapped).toContain('function compileUnrecorded(source: string');
    expect(wrapped.split('export function compile(')).toHaveLength(2);
  });

  it('refuses a compile.ts that it cannot wrap', () => {
    expect(() => recordingModule('export const compile = () => 0;')).toThrow('no program can be');
  });

  it('records the program, its shaders and its place, from a run of a test file', () => {
    const file = 'src/compiler/ts/glsl-float-mod-assign.test.ts';
    const dir = mkdtempSync(join(tmpdir(), 'test-shaders-'));
    try {
      const run = spawnSync(process.execPath, ['test', '--preload', SHADER_RECORDER, file], {
        encoding: 'utf8',
        env: { ...process.env, [RECORD_DIR]: dir },
      });
      expect(run.status, run.stderr).toBe(0);
      const { ran, programs } = readRecords(dir);
      expect([...ran]).toEqual([file]);
      expect(programs.length).toBeGreaterThan(0);
      for (const p of programs) {
        expect(p.at).toMatch(/^src\/compiler\/ts\/glsl-float-mod-assign\.test\.ts:\d+$/);
        expect(p.source).toContain('use typeshade');
        expect(p.wgsl).toContain('fn ');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('reads the files that ran and the programs of each worker', () => {
    const p = program('src/a.test.ts', 'fn a() {}');
    const read = parseRecords([
      `${JSON.stringify(p)}\n${JSON.stringify({ ran: 'src/a.test.ts' })}\n`,
      `${JSON.stringify({ ran: 'src/b.test.ts' })}\n`,
    ]);
    expect([...read.ran]).toEqual(['src/a.test.ts', 'src/b.test.ts']);
    expect(read.programs).toEqual([p]);
  });
});

describe('the texts that the gate judges', () => {
  it('judges one text once and keeps each test that emits it', () => {
    const { shaders } = shadersOf([program('a', 'fn a() {}'), program('b', 'fn a() {}')]);
    expect(shaders).toHaveLength(1);
    expect(shaders[0]!.from.map((p) => p.test)).toEqual(['a', 'b']);
  });

  it('judges only an authored stage, both for a link, and a library inside a host program', () => {
    const glsl = { vertex: 'V', fragment: 'F' };
    const { shaders } = shadersOf([
      program('a', '1', { ...glsl, stages: ['fragment'] }),
      program('a', '2', { ...glsl, stages: ['vertex', 'fragment'] }),
      program('a', '3', { ...glsl, library: 'float under();' }),
      program('a', '4', glsl),
    ]);
    const texts = shaders.filter((s) => s.kind === 'glsl');
    expect(texts.map((s) => [s.vertex, s.fragment?.includes('F')])).toEqual([
      [undefined, true],
      ['V', true],
      [undefined, false],
    ]);
    expect(texts[2]!.fragment).toMatch(/^#version 300 es\n[^]*float under\(\);\n[^]*void main\(\)/);
  });

  it('leaves out and counts a program whose host supplies a symbol', () => {
    const read = shadersOf([program('a', 'fn a() {}', { hostSymbols: true })]);
    expect(read).toEqual({ shaders: [], hostSymbols: 1 });
  });
});

describe('the verdict of the test shader gate', () => {
  const corpus = corpusOf(program('src/a.test.ts', 'fn a() {}'));
  const { shaders } = shadersOf(corpus.programs);
  const refused = { errors: ['3:1 the operand must be a reference'] };

  it('fails with the program, the target and the message of a refusal', () => {
    const { failures } = judge(corpus, shaders, [refused], []);
    expect(failures).toHaveLength(1);
    for (const part of ['src/a.test.ts:7', 'WGSL on Tint', refused.errors[0]!, 'use typeshade'])
      expect(failures[0]).toContain(part);
  });

  it('takes a listed refusal, and only of its file, target and message', () => {
    expect(judge(corpus, shaders, [refused], [listed])).toEqual({
      failures: [],
      accepted: 0,
      unsupported: new Map(),
      known: new Map([['#1', 1]]),
    });
    for (const other of [
      { test: 'src/b.test.ts' },
      { by: 'webgl2' as const },
      { message: 'x' },
      { program: 'fn b' },
    ])
      expect(judge(corpus, shaders, [refused], [{ ...listed, ...other }]).failures[0]).toContain(
        'refuses it',
      );
  });

  it('fails on a stale entry of a file that ran, and not of a file that did not run', () => {
    expect(judge(corpus, shaders, [ok], [listed]).failures[0]).toContain('Remove the entry');
    const elsewhere = { ...listed, test: 'src/b.test.ts' };
    expect(judge(corpus, shaders, [ok], [elsewhere]).failures).toEqual([]);
  });

  it('counts a text whose feature the adapter does not have, and does not accept it', () => {
    const read = judge(corpus, shaders, [{ errors: [], unsupported: 'enable subgroups' }], []);
    expect(read).toMatchObject({ failures: [], accepted: 0 });
    expect([...read.unsupported]).toEqual([['enable subgroups', 1]]);
  });
});

describe('a collection that went quiet', () => {
  const floor = { share: 0.8, wgsl: 2, glsl: 0 };
  const files = Array.from({ length: 10 }, (_, i) => `src/${i}.test.ts`);
  const some = (n: number): readonly [Corpus, readonly Shader[], Expected] => {
    const programs = files.slice(0, n).map((f) => program(f, `fn ${f}`));
    const corpus = { ran: new Set(files), programs };
    return [corpus, shadersOf(programs).shaders, expectedOf(corpus, files)];
  };

  it('fails when no test file ran under the recorder', () => {
    const empty = { ran: new Set<string>(), programs: [] };
    expect(quiet(empty, [], { files: 0, silent: [] }, false, floor)[0]).toContain('is empty');
  });

  it('fails when the files that call compile() stop giving programs', () => {
    expect(quiet(...some(8), false, floor)).toEqual([]);
    expect(quiet(...some(5), false, floor)[0]).toContain('5 of 10');
    expect(quiet(...some(0), false, floor)[0]).toContain('went quiet');
  });

  it('fails when the whole suite gives fewer texts than the floor', () => {
    const [corpus, shaders, expected] = some(10);
    expect(quiet(corpus, shaders, expected, true, floor)).toEqual([]);
    expect(quiet(corpus, shaders, expected, true, { ...floor, wgsl: 11 })[0]).toContain('shrank');
    expect(quiet(corpus, shaders, expected, false, { ...floor, wgsl: 11 })).toEqual([]);
  });

  it('finds the files that call compile()', () => {
    const calls = testFiles(process.cwd()).filter((f) => callsCompile(readFileSync(f, 'utf8')));
    expect(calls.length).toBeGreaterThan(300);
    expect(calls).toContain('src/compiler/ts/for-loop.test.ts');
  });
});

describe('the list of known refusals', () => {
  it('names a test file that exists, a message, and an issue for a bug or that it has none', () => {
    const inventory = new Set(testFiles(process.cwd()));
    for (const k of KNOWN) {
      expect(inventory.has(k.test), k.test).toBe(true);
      expect(k.message.length, k.test).toBeGreaterThan(5);
      expect(k.reason, k.test).toMatch(k.why === 'bug' ? /^(?:#\d+|no issue yet: )/ : /^\w{3}/);
    }
  });
});
