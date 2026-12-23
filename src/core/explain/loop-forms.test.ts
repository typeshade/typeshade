import { describe, expect, it } from 'bun:test';
import { costIn, explained } from '../../testing/explained.js';
import {
  LEAVES_EARLY,
  MULTIPLIED,
  TOO_LONG,
  TOO_MANY_TURNS,
  type LoopInTarget,
} from './loop-forms.js';
import { NOT_COUNTED } from './turns.js';

const source = (loop: string): string => `"use typeshade";
class U { n: i32; k: f32; }
declare const u: uniform<U>;
@fragment
export function fs(pos: builtin<"position">): vec4 {
  let a = pos.x;
  ${loop}
  return vec4(a);
}
`;

const formOf = (loop: string) =>
  (['wgsl', 'glsl'] as const).map((target) => {
    const { form, copies, why } = costIn(explained(source(loop)), target).loops[0]!;
    return { form, copies, why };
  });

const both = (x: LoopInTarget): LoopInTarget[] => [x, x];
const stays = (why: string) => both({ form: 'loop', copies: 1, why: [why] });

describe('the form of a loop in the text of a target', () => {
  it('says that a short loop is written out', () => {
    expect(formOf('for (let i = 0; i < 4; i++) { a += sin(a * f32(i)); }')).toEqual(
      both({ form: 'written-out', copies: 0, why: [] }),
    );
  });

  it('says that a loop with no turn is removed', () => {
    expect(formOf('for (let i = 0; i < 0; i++) { a += sin(a); }')).toEqual(
      both({ form: 'removed', copies: 0, why: [] }),
    );
  });

  it('gives one reason for each loop that stays', () => {
    expect(formOf('for (let i = 0; i < 9; i++) { a += sin(a); }')).toEqual(stays(TOO_MANY_TURNS));
    expect(formOf('for (let i = 0; i < u.n; i++) { a += sin(a); }')).toEqual(stays(NOT_COUNTED));
    expect(formOf('for (let i = 0; i < 4; i++) { a += sin(a); if (a > 2.) { break; } }')).toEqual(
      stays(LEAVES_EARLY),
    );
    expect(formOf('for (let i = 1; i < 16; i *= 2) { a += sin(a * f32(i)); }')).toEqual(
      stays(MULTIPLIED),
    );
    const long = Array.from({ length: 9 }, (_, k) => `a = sin(a * ${String(k)}.5) + cos(a);`);
    expect(formOf(`for (let i = 0; i < 8; i++) { ${long.join(' ')} }`)).toEqual(stays(TOO_LONG));
  });

  it('reads the turns of the emitted loop where the loop of the source has no one count', () => {
    const { loops } = costIn(
      explained(
        source('for (let i = 0; i < 4; i++) { for (let j = 0; j < i + 9; j++) { a += sin(a); } }'),
      ),
      'wgsl',
    );
    expect(loops.map((l) => [l.turns.value, l.form, l.copies, l.why])).toEqual([
      [null, 'loop', 4, [TOO_MANY_TURNS]],
      [4, 'written-out', 0, []],
    ]);
  });
});
