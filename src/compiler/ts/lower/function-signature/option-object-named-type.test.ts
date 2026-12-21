// Verifies: Rule 6.6, Rule 6.9
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../../testing/both-halves.js';
import {
  ALL_PLACES,
  STRUCT_NAMES,
  namedForms,
  takesLikeInPlace,
} from '../../../../testing/options-object-fixtures.js';
import { sameModule } from '../../../../testing/option-value-fixtures.js';

describe('an options object written as a named type is read as the options (Rule 6.6)', () => {
  for (const place of ALL_PLACES) {
    describe(place.name, () => {
      it.each(namedForms(place.key, place.value).map((f) => [f.form, f] as const))(
        '%s emits the module of the same options in place and no struct for the type',
        (_form, form) => {
          takesLikeInPlace(place, form);
        },
      );
    });
  }

  it('issue #2015: a named interpolate emits @interpolate(flat) and no struct', () => {
    const halves = bothTake(
      '"use typeshade";\ntype ObjI = { interpolate: "flat" };\n' +
        '@fragment export function fs(): location<0, vec4, ObjI> {\n  return vec4(1);\n}\n',
    );
    expect(halves.result.wgsl).toContain(
      '@fragment\nfn fs() -> @location(0) @interpolate(flat) vec4<f32> {',
    );
    expect(halves.result.wgsl).not.toContain('struct');
  });

  it('a named invariant on a position result emits @invariant @builtin(position)', () => {
    const halves = bothTake(
      '"use typeshade";\ntype Pos = { invariant: true };\n' +
        '@vertex export function vs(): builtin<"position", Pos> {\n  return vec4(0);\n}\n',
    );
    expect(halves.result.wgsl).toContain('-> @invariant @builtin(position) vec4<f32>');
    expect(halves.result.wgsl).not.toMatch(STRUCT_NAMES);
  });

  it('the GLSL of a named option equals the GLSL of the option in place', () => {
    const named = bothTake(
      '"use typeshade";\ninterface Flat { interpolate: "flat" }\n' +
        '@fragment export function fs(): location<0, vec4, Flat> { return vec4(1); }',
    );
    const inPlace = bothTake(
      '"use typeshade";\n' +
        '@fragment export function fs(): location<0, vec4, { interpolate: "flat" }> { return vec4(1); }',
    );
    sameModule(named, inPlace);
    expect(named.result.glsl).toEqual(inPlace.result.glsl);
  });
});
