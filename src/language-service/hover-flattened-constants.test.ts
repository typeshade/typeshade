import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const LIB = '/p/lib.shade.ts';
const MAIN = '/p/main.shade.ts';

const MEMBERS = `export enum Mode { Lit, Dark }
export class Ray { static UP: f32 = 3.; reach: f32 = 1.; }
export namespace Tone {
  export const GAMMA: f32 = 2.2;
  export const WARM: vec3 = vec3(1.);
  const own: f32 = 4.;
  export function scale(x: f32): f32 { return x * own * GAMMA; }
  export namespace Deep { export const EDGE: f32 = 5.; export function edge(): f32 { return EDGE; } }
}
`;

const SAME_SHORT_NAMES = `const GAMMA: f32 = 1.;
const WARM: f32 = 1.;
const own: f32 = 1.;
const EDGE: f32 = 1.;
const UP: f32 = 1.;
const Lit: f32 = 1.;
export function top(): f32 { return GAMMA + WARM + own + EDGE + UP + Lit; }
`;

const READS = `export function reads(x: f32): f32 {
  return Tone.scale(x) + Tone.GAMMA + Tone.WARM.x + Tone.Deep.edge() + Ray.UP + f32(Mode.Lit);
}
`;

const fence = (text: string): string => `\`\`\`ts\n${text}\n\`\`\``;

const hoverIn = (files: Readonly<Record<string, string>>, uri: string) => {
  const service = createTypeshadeLanguageService();
  for (const [name, text] of Object.entries(files)) service.openDocument(name, text);
  return (needle: string, skip = 0): string | undefined => {
    const at = files[uri]!.indexOf(needle);
    if (at < 0) throw new Error(`"${needle}" is not in ${uri}`);
    return service.getHover(uri, service.positionAt(uri, at + skip))?.contents;
  };
};

const READ_LINES: readonly (readonly [string, number, string])[] = [
  ['Tone.GAMMA', 5, 'const Tone.GAMMA: f32'],
  ['Tone.WARM', 5, 'const Tone.WARM: vec3'],
  ['Ray.UP', 4, '(property) Ray.UP: f32'],
  ['Mode.Lit', 5, '(enum member) Mode.Lit = 0'],
];

const DECLARED_LINES: readonly (readonly [string, number, string])[] = [
  ['GAMMA: f32 = 2.2', 0, 'const Tone.GAMMA: f32'],
  ['* GAMMA;', 2, 'const Tone.GAMMA: f32'],
  ['WARM: vec3', 0, 'const Tone.WARM: vec3'],
  ['own: f32 = 4.', 0, 'const own: f32'],
  ['* own', 2, 'const own: f32'],
  ['EDGE: f32 = 5.', 0, 'const Tone.Deep.EDGE: f32'],
  ['return EDGE;', 7, 'const Tone.Deep.EDGE: f32'],
  ['UP: f32 = 3.', 0, '(property) Ray.UP: f32'],
  ['Lit, Dark', 0, '(enum member) Mode.Lit = 0'],
];

describe('the hover of a constant that the module emits under a flattened name (#1221)', () => {
  const alone = `"use typeshade";\n${MEMBERS}${READS}`;
  const beside = `"use typeshade";\n${MEMBERS}${SAME_SHORT_NAMES}${READS}`;
  const main = `"use typeshade";
import { Tone, Ray, Mode } from "./lib.shade.ts";
${SAME_SHORT_NAMES}${READS}`;

  it('both halves take the programs', () => {
    bothTake(alone);
    bothTake(beside);
    bothTake(main, {
      fileName: MAIN,
      compile: { readDocument: (name) => (name === LIB ? beside : undefined) },
    });
  });

  it('shows the written name beside a top-level constant of the same short name', () => {
    const hover = hoverIn({ [LIB]: beside }, LIB);
    for (const [needle, skip, line] of [...READ_LINES, ...DECLARED_LINES])
      expect([needle, hover(needle, skip)]).toEqual([needle, fence(line)]);
  });

  it('shows the same line where no top-level constant has the short name', () => {
    const hover = hoverIn({ [LIB]: alone }, LIB);
    for (const [needle, skip, line] of [...READ_LINES, ...DECLARED_LINES])
      expect([needle, hover(needle, skip)]).toEqual([needle, fence(line)]);
  });

  it('shows the same line across an import', () => {
    const hover = hoverIn({ [LIB]: beside, [MAIN]: main }, MAIN);
    for (const [needle, skip, line] of READ_LINES)
      expect([needle, hover(needle, skip)]).toEqual([needle, fence(line)]);
  });

  it("keeps the compiler's type, which TypeScript erases", () => {
    const source = `"use typeshade";
class Ray { static DIR = vec3(1.) * 2.; reach: f32 = 1.; }
namespace Tone {
  export const SUM = u32(3) + u32(4);
  export const WAVE = Math.sin(1.);
  export const ON = true;
}
const DIR: f32 = 1.;
const SUM: f32 = 1.;
const WAVE: f32 = 1.;
const ON: f32 = 1.;
export function reads(x: f32): f32 {
  return length(Ray.DIR) + f32(Tone.SUM) + Tone.WAVE + (Tone.ON ? x : DIR + SUM + WAVE + ON);
}
`;
    const { hover } = bothTake(source);
    expect(hover('DIR) + f32')).toBe(fence('(property) Ray.DIR: vec3'));
    expect(hover('SUM) + Tone')).toBe(fence('const Tone.SUM: u32'));
    expect(hover('WAVE + (Tone')).toBe(fence('const Tone.WAVE: f32'));
    expect(hover('ON ? x')).toBe(fence('const Tone.ON: bool'));
  });

  it.each(['{ a: f32 }', '(x: f32) => f32'])(
    'keeps the whole name of a class whose type parameter extends %s',
    (constraint) => {
      const { hover } = bothHalves(`"use typeshade";
class B<T extends ${constraint}> { static UP: f32 = 2.; reach: f32 = 1.; }
const UP: f32 = 1.;
export function reads(x: f32): f32 { return x * B.UP + UP; }
`);
      expect(hover('UP + UP')).toBe(
        fence(`(property) B<T extends ${constraint.replace('a: f32', 'a: f32;')}>.UP: f32`),
      );
    },
  );

  it('keeps the line of the top-level constant itself', () => {
    const hover = hoverIn({ [LIB]: beside }, LIB);
    expect(hover('GAMMA: f32 = 1.')).toBe(fence('const GAMMA: f32'));
    expect(hover('return GAMMA +', 7)).toBe(fence('const GAMMA: f32'));
    expect(hover('Lit: f32 = 1.')).toBe(fence('const Lit: f32'));
  });

  it('reads a member of an import that the program does not keep by its written name', () => {
    const unread = `"use typeshade";
import { Ray } from "./lib.shade.ts";
const UP: f32 = 1.;
function never(): f32 { return Ray.UP; }
const broken: f32 = ;
`;
    const hover = hoverIn({ [LIB]: beside, [MAIN]: unread }, MAIN);
    expect(hover('Ray.UP', 4)).toBe(fence('(property) Ray.UP: f32'));
  });
});
