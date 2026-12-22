import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CompilerOptions, Project } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { withOpenProject } from '../../src/compiler/ts/program/open-project.js';
import { tscDiagnostics, type TscDiagnostic } from '../../src/testing/tsc-diagnostics.js';
import { readEntries } from './entries.js';
import { OUTPUT_TYPES, namedMembers, namedMembersOf } from './named-members.js';
import { optionMembers, optionMembersOf, type OptionMember } from './option-members.js';
import { optionsFor } from './run.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TIMEOUT = 300_000;

function assignmentOf(type: string, path: readonly string[]): string {
  const last = JSON.stringify(path[path.length - 1]);
  if (path.length === 1) return `{ ...base${type}, ${last}: undefined }`;
  const owner = path.slice(0, -1);
  const value = owner.reduce((v, k) => `${v}[${JSON.stringify(k)}]!`, `base${type}`);
  return `{ ...(${value}), ${last}: undefined }`;
}

function typeOf(type: string, path: readonly string[]): string {
  return path.slice(0, -1).reduce((t, k) => `NonNullable<${t}[${JSON.stringify(k)}]>`, type);
}

function consumerSource(
  members: readonly OptionMember[],
  importFrom: (entry: string) => string,
): string {
  const types = [...new Map(members.map((m) => [m.type, m.entry])).entries()];
  const lines = types.map(
    ([type, entry]) => `import type { ${type} } from '${importFrom(entry)}';`,
  );
  for (const [type] of types) lines.push(`declare const base${type}: ${type};`);
  let n = 0;
  for (const m of members) {
    lines.push(
      `export const a${String(n++)}: ${typeOf(m.type, m.path)} = ${assignmentOf(m.type, m.path)};`,
    );
  }
  return `${lines.join('\n')}\n`;
}

const consumerErrors = (dir: string, file: string, options: CompilerOptions): TscDiagnostic[] =>
  tscDiagnostics([join(dir, file)], options).filter((d) => d.fileName?.endsWith(file) === true);

const describeError = (source: string, d: TscDiagnostic): string =>
  `${source.split('\n')[(d.line ?? 1) - 1]} :: ${d.message.slice(0, 160)}`;

const withPlantedProject = <T>(file: string, use: (project: Project) => T): T =>
  withOpenProject(
    {
      files: [],
      rootFiles: [file],
      compilerOptions: optionsFor(ROOT, 'plain', 'exactOptionalPropertyTypes'),
      disk: 'read',
    },
    use,
  );

describe('every optional member of an exported input Options type accepts undefined (change 0182, S6b)', () => {
  const entries = readEntries(ROOT);
  const files = new Map(entries.map((e) => [e.name, resolve(ROOT, e.file)]));

  it(
    'names undefined in each optional member of each exported *Options type',
    () => {
      const members = optionMembers(ROOT);
      expect(members.length).toBeGreaterThan(100);
      expect(members.filter((m) => !m.widened).map((m) => `${m.type}.${m.path.join('.')}`)).toEqual(
        [],
      );
    },
    TIMEOUT,
  );

  it(
    'compiles a consumer file that passes undefined to each of them under exactOptionalPropertyTypes',
    () => {
      const members = optionMembers(ROOT);
      const dir = mkdtempSync(join(tmpdir(), 'option-members-'));
      try {
        const source = consumerSource(members, (entry) => {
          const file = files.get(entry)!;
          return relative(dir, file).replace(/\\/g, '/').replace(/\.ts$/, '.js');
        });
        writeFileSync(join(dir, 'consumer.ts'), source);
        const options = optionsFor(ROOT, 'dom', 'exactOptionalPropertyTypes');
        const errors = consumerErrors(dir, 'consumer.ts', options);
        expect(errors.map((d) => describeError(source, d))).toEqual([]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    TIMEOUT,
  );

  it(
    'widens each named type that an option reaches, unless it is a listed output type',
    () => {
      const rows = namedMembers(ROOT);
      const reached = new Set(rows.map((r) => r.type));
      expect(
        rows
          .filter((r) => !r.widened && !OUTPUT_TYPES.includes(r.type))
          .map((r) => `${r.type}.${r.path} (${r.file})`),
      ).toEqual([]);
      expect(OUTPUT_TYPES.filter((type) => !reached.has(type))).toEqual([]);
      for (const input of ['ResourceDeclaration', 'EmitPlugin', 'LintConfig', 'DebugBreakpoint']) {
        expect(reached.has(input)).toBe(true);
      }
    },
    TIMEOUT,
  );

  it(
    'compiles a consumer file that passes undefined to each member of a named input type',
    () => {
      const rows = namedMembers(ROOT).filter((r) => !OUTPUT_TYPES.includes(r.type));
      const dir = mkdtempSync(join(tmpdir(), 'option-members-'));
      try {
        const types = [...new Map(rows.map((r) => [r.type, r.file])).entries()];
        const lines = types.map(
          ([type, file]) =>
            `import type { ${type} } from '${relative(dir, resolve(ROOT, file)).replace(/\\/g, '/').replace(/\.ts$/, '.js')}';`,
        );
        for (const [type] of types) lines.push(`declare const base${type}: ${type};`);
        rows.forEach((r, n) => {
          lines.push(`export const n${String(n)}: ${r.type} = ${assignmentOf(r.type, [r.path])};`);
        });
        const source = `${lines.join('\n')}\n`;
        writeFileSync(join(dir, 'consumer.ts'), source);
        const options = optionsFor(ROOT, 'dom', 'exactOptionalPropertyTypes');
        const errors = consumerErrors(dir, 'consumer.ts', options);
        expect(rows.length).toBeGreaterThan(10);
        expect(errors.map((d) => describeError(source, d))).toEqual([]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    TIMEOUT,
  );

  it('walks named types through Readonly, Record, Map and an anonymous literal of a planted option', () => {
    const dir = mkdtempSync(join(tmpdir(), 'option-members-'));
    try {
      const file = join(dir, 'planted.ts');
      writeFileSync(
        file,
        'export interface Inner { a?: string; n?: { z?: number } | undefined }\n' +
          'export interface Other { b?: string | undefined }\n' +
          'export interface Third { c?: number }\n' +
          'export interface PlantedOptions {\n' +
          '  r?: Readonly<Record<string, Inner>> | undefined;\n' +
          '  m?: Map<string, Other> | undefined;\n' +
          '  l?: { deep?: { t: Third } | undefined } | undefined;\n' +
          '}\n',
      );
      const read = withPlantedProject(file, (project) =>
        namedMembersOf(project, [{ name: '.', file }], `${dir}/`),
      )
        .map((m) => `${m.type}.${m.path}:${String(m.widened)}`)
        .sort();
      expect(read).toEqual([
        'Inner.a:false',
        'Inner.n.z:false',
        'Inner.n:true',
        'Other.b:true',
        'Third.c:false',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads widened and unwidened members of a planted type, and refuses an entry that does not resolve', () => {
    const dir = mkdtempSync(join(tmpdir(), 'option-members-'));
    try {
      const file = join(dir, 'planted.ts');
      writeFileSync(
        file,
        'export interface POptions { x?: string; y?: string | undefined; n?: { z?: number } | undefined; r: number }\n' +
          'export type QOptions = { u?: boolean } | { v?: never };\n',
      );
      const read = withPlantedProject(file, (project) =>
        optionMembersOf(project, [{ name: '.', file }]),
      ).map((m) => `${m.type}.${m.path.join('.')}:${String(m.widened)}`);
      expect(read.sort()).toEqual([
        'POptions.n.z:false',
        'POptions.n:true',
        'POptions.x:false',
        'POptions.y:true',
        'QOptions.u:false',
        'QOptions.v:false',
      ]);
      expect(() =>
        withPlantedProject(file, (project) =>
          optionMembersOf(project, [{ name: './gone', file: join(dir, 'gone.ts') }]),
        ),
      ).toThrow(/does not resolve/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails on a member that does not name undefined, so the instrument can fail', () => {
    const dir = mkdtempSync(join(tmpdir(), 'option-members-'));
    try {
      const member = (widened: boolean): OptionMember => ({
        entry: '.',
        type: 'A',
        path: ['x'],
        widened,
      });
      const check = (declaration: string): number => {
        const source = `${declaration}\ndeclare const baseA: A;\nexport const a: A = ${assignmentOf('A', member(true).path)};\n`;
        writeFileSync(join(dir, 'planted.ts'), source);
        return tscDiagnostics(
          [join(dir, 'planted.ts')],
          optionsFor(ROOT, 'plain', 'exactOptionalPropertyTypes'),
        ).length;
      };
      expect(check('interface A { x?: string }')).toBeGreaterThan(0);
      expect(check('interface A { x?: string | undefined }')).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
