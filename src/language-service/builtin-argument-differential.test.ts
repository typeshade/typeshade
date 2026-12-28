import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { SHADE_DTS } from './ambient.js';
import { ambientService } from './ambient-fixtures.js';
import { createTypeshadeLanguageService } from './service.js';

const declared = [...SHADE_DTS.matchAll(/^declare function (\w+)/gm)].map((m) => m[1]!);
const math = /interface MathObject[^{]*\{([\s\S]*?)\n\}/.exec(SHADE_DTS)![1]!;
const members = [...math.matchAll(/^ {2}(\w+)(?:<[^\n]*>)?\(/gm)].map((m) => `Math.${m[1]!}`);
const NAMES = [...new Set([...declared, ...members])];

const PARAMETERS =
  'v: T, w: T[], u: array<T, 3>, q: any, b: bool, i: i32, x: f32, t: texture_2d<f32>, s: sampler';

const BESIDE = ['w', 'u', 'q', 'v as any', 'b', 'i', 'x', 't', 's', '1.0', '1', 'true'];

const fill = (length: number, at: number, mine: string, other: string): string[] =>
  Array.from({ length }, (_, i) => (i === at ? mine : other));

const alike = NAMES.flatMap((name) =>
  [1, 2, 3, 4].map((n) => `${name}(${fill(n, 0, 'v', 'v').join(', ')})`),
);

const mixed = BESIDE.flatMap((other) =>
  NAMES.flatMap((name) =>
    [2, 3].flatMap((n) =>
      Array.from({ length: n }, (_, at) => `${name}(${fill(n, at, 'v', other).join(', ')})`),
    ),
  ),
);

const lineOf = (call: string, i: number): string =>
  `export function shape${i}<T>(${PARAMETERS}): void { const q0 = ${call}; }`;

const sourceOf = (lines: readonly string[]): string => ['"use typeshade";', ...lines].join('\n');

const PART = 500;

function inParts<R>(
  calls: readonly string[],
  read: (part: readonly string[]) => Iterable<readonly [number, R]>,
): ReadonlyMap<number, R> {
  const out = new Map<number, R>();
  for (let from = 0; from < calls.length; from += PART)
    for (const [i, said] of read(calls.slice(from, from + PART))) out.set(from + i, said);
  return out;
}

const told = (calls: readonly string[]): ReadonlyMap<number, string> =>
  inParts(calls, (part) =>
    compile(sourceOf(part.map(lineOf)), { fileName: 'a.shade.ts' })
      .diagnostics.filter((d) => d.message.includes(' does not take '))
      .map((d) => [d.line - 2, d.message] as const),
  );

const CALLS = [...new Set([...alike, ...mixed])];
const REFUSED = [...told(CALLS).keys()].map((i) => CALLS[i]!);
const SENTENCES = told(REFUSED);

function editorOf<R>(
  open: () => ReturnType<typeof ambientService>,
  read: (code: unknown, message: string) => R,
): ReadonlyMap<number, readonly R[]> {
  return inParts(REFUSED, (part) => {
    const service = open();
    service.openDocument('a.shade.ts', sourceOf(part.map(lineOf)));
    const said = new Map<number, R[]>();
    for (const d of service.getDiagnostics('a.shade.ts')) {
      if (d.severity !== 'error') continue;
      const line = d.range.start.line - 1;
      said.set(line, [...(said.get(line) ?? []), read(d.code, d.message)]);
    }
    return said;
  });
}

describe('compile() refuses an argument of a builtin only where the editor does (Rule 12.7)', () => {
  it('judges a builtin with one argument and with several, and a member of Math', () => {
    for (const call of ['abs(v)', 'max(x, v)', 'clamp(v, 1.0, 1.0)', 'Math.sin(v)', 'f32(v)'])
      expect(REFUSED).toContain(call);
  });

  it("refuses no line that TypeScript's checker takes, nor one that it refuses for arity", () => {
    const codes = editorOf(ambientService, (code) => code);
    const wrong = REFUSED.filter((_, i) => {
      const said = (codes.get(i) ?? []).filter((code) => typeof code === 'number');
      return said.length === 0 || said.some((code) => code !== 2345 && code !== 2769);
    });
    expect(wrong).toEqual([]);
  });

  it("shows in the editor the compiler's sentence and nothing more", () => {
    const shown = editorOf(
      () => createTypeshadeLanguageService({}),
      (_, message) => message,
    );
    const differs = REFUSED.filter((_, i) => {
      const said = shown.get(i) ?? [];
      return said.length !== 1 || said[0] !== SENTENCES.get(i);
    });
    expect(differs).toEqual([]);
  });

  it.each(['i32', 'u32', 'f32', 'bool', 'vec3'])(
    'reports the sentence alone for a refused generic that is instantiated with %s',
    (type) => {
      const calls = REFUSED.filter((call) => /\((v(, )?)+\)$/.test(call));
      const more = inParts(calls, (part) => {
        const lines = part.map(
          (call, i) =>
            `function g${i}<T>(v: T): void { const q0 = ${call}; } ` +
            `export function k${i}(a: ${type}): void { g${i}(a); }`,
        );
        return compile(sourceOf(lines), { fileName: 'a.shade.ts' })
          .diagnostics.filter(
            (d) => d.category === 'error' && !d.message.includes(' does not take '),
          )
          .map((d) => [d.line - 2, d.message] as const);
      });
      expect([...more].map(([i, message]) => `${calls[i]!}: ${message}`)).toEqual([]);
    },
  );
});
