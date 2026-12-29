// Verifies: Rule 6.3 (docs/language-design.md; traced in reqs/).

import { describe, it } from 'bun:test';
import { bothRefuse } from '../../testing/both-halves.js';

const MUST_BE_CONSTANT =
  'must be constant: a literal, a whole earlier module const, a constructor over those, or arithmetic over those. ' +
  'It may call a math builtin over those, but not a declared function or a derivative, and it cannot read a resource, or take a component, field or element inside a larger expression.';

const reading = (module: string, read: string): string =>
  `"use typeshade";\n${module}\n@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(${read}, 0, 0, 1); }\n`;

describe('what stays refused beside the lift (change 0169, P6)', () => {
  it('refuses an integer constant over an operation that needs a run-time value', () => {
    for (const init of ['i32(sqrt(-1.))', 'i32(1. / 0.)']) {
      bothRefuse(
        reading(`const N: i32 = ${init};`, 'f32(N + 1)'),
        'TS8003',
        `Module const "N" ${MUST_BE_CONSTANT}`,
      );
    }
  });

  it('refuses an integer constant over a conversion of a lifted constant', () => {
    bothRefuse(
      reading('const K: f32 = sqrt(-1.);\nconst N: i32 = i32(K);', 'f32(N + 1)'),
      'TS8003',
      `Module const "N" ${MUST_BE_CONSTANT}`,
    );
  });

  it('refuses a literal past the range of f32', () => {
    bothRefuse(
      reading('const K: f32 = 1e40;', 'K'),
      'TS8003',
      '1e+40 is outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.',
    );
  });

  it('keeps the two sentences of a scalar f64 constant', () => {
    bothRefuse(
      reading('const K: f64 = f64(1.) / f64(0.);', 'f32(K)'),
      'TS8003',
      '"f64(1.) / f64(0.)" is evaluated when the shader runs, and a module constant has no such time. ' +
        'A module constant with this form is not supported yet. The form compiles inside a function.',
    );
    bothRefuse(
      reading('const K: f64 = sqrt(f64(-1.));', 'f32(K)'),
      'TS8003',
      'Module const "K" is f64, but its value cannot be represented by two finite f32 words. ' +
        "Use a finite value within the emulated double's f32 range.",
    );
  });
});
