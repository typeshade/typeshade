// Verifies: Rule 12.7

import type { ExpressionStatement } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import type { CompileTsSourceResult } from '../compiler/ts/source-file.js';
import { bothRefuse, bothTake } from '../testing/both-halves.js';
import { loweredTypeAt } from './hover/call-types.js';
import { createTypeshadeLanguageService } from './service.js';

const lineOf = (hover: string | undefined): string => (hover ?? '').split('\n')[1] ?? '';

function helpAt(source: string, needle: string) {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.shade.ts', source);
  return service.getSignatureHelp(
    'a.shade.ts',
    service.positionAt('a.shade.ts', source.indexOf(needle) + needle.indexOf('(') + 1),
  );
}

describe('a vector constructor takes its own component type', () => {
  const program = (call: string, ret: string): string =>
    `"use typeshade"\nexport function f(k: i32, u: u32): ${ret} {\n  return ${call}\n}\n`;

  it('shows i32 and u32 components at a call, in the hover and in signature help', () => {
    const cases: [string, string, string][] = [
      ['vec2i(1, 2)', 'vec2i', 'vec2i(x: i32, y: i32): vec2i'],
      ['vec3u(1, 2, 3)', 'vec3u', 'vec3u(x: u32, y: u32, z: u32): vec3u'],
      ['vec4i(k, k, 3, 4)', 'vec4i', 'vec4i(x: i32, y: i32, z: i32, w: i32): vec4i'],
    ];
    for (const [call, ret, line] of cases) {
      const source = program(call, ret);
      const halves = bothTake(source);
      expect(lineOf(halves.hover(call))).toBe(`function ${line}`);
      const help = helpAt(source, call)!;
      expect(help.signatures[help.activeSignature]!.label).toBe(line);
      const name = call.slice(0, call.indexOf('('));
      expect(help.signatures.map((s) => s.label).join('\n')).not.toMatch(/\bf32\b|number/);
      expect(help.signatures.map((s) => s.label)).toContain(`${name}(): ${ret}`);
    }
  });

  it('shows i32 for every scalar of a refused mixed call', () => {
    const source = `"use typeshade"\nexport function f(a: vec2, k: i32): vec4i {\n  return vec4i(a.x, k, 3, 4)\n}\n`;
    const halves = bothRefuse(
      source,
      'TS8003',
      'Vector constructor element type mismatch: expected i32.',
    );
    expect(lineOf(halves.hover('vec4i(a'))).toBe(
      'function vec4i(x: i32, y: i32, z: i32, w: i32): vec4i',
    );
  });
});

describe('away from a call a generic vector constructor writes its type argument', () => {
  const source = `"use typeshade"\nexport function f(): vec3 {\n  return vec3(true, false, true)\n}\n`;
  const sentence = 'Vector constructor element type mismatch: expected f32.';

  it('writes the boolean forms as vec3<bool>(…): vec3b', () => {
    bothRefuse(source, 'TS8003', sentence);
    const labels = helpAt(source, 'vec3(true')!.signatures.map((s) => s.label);
    expect(labels).toContain('vec3<bool>(x: bool, y: bool, z: bool): vec3b');
    expect(labels).toContain('vec3<bool>(value: bool): vec3b');
    expect(labels.filter((l) => /^vec3\(.*\bbool\b.*\): vec3$/.test(l))).toEqual([]);
  });

  it('activates the form that the hover shows at a refused call', () => {
    const halves = bothRefuse(source, 'TS8003', sentence);
    const help = helpAt(source, 'vec3(true')!;
    const line = lineOf(halves.hover('vec3(true'));
    expect(line).toBe('function vec3<bool>(x: bool, y: bool, z: bool): vec3b');
    expect(`function ${help.signatures[help.activeSignature]!.label}`).toBe(line);
  });
});

describe('a span that the compiler typed twice has no type', () => {
  it('is left to the Checker route, not given the last type', () => {
    const sourceFile = parseSourceFile('a.ts', 'dot(a, b)');
    const call = (sourceFile.statements[0] as ExpressionStatement).expression;
    const f32 = { kind: 'scalar', scalar: 'f32' } as const;
    const i32 = { kind: 'scalar', scalar: 'i32' } as const;
    const at = (...types: (typeof f32 | typeof i32)[]): CompileTsSourceResult =>
      ({
        expressions: types.map((type) => ({ start: 0, length: call.getEnd(), type })),
      }) as unknown as CompileTsSourceResult;
    expect(loweredTypeAt(at(f32, f32), sourceFile, call)).toEqual(f32);
    expect(loweredTypeAt(at(f32, i32), sourceFile, call)).toBeUndefined();
  });
});
