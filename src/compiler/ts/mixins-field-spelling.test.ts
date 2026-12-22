import { describe, it } from 'bun:test';
import { bothRefuse } from '../../testing/both-halves.js';

describe('two mixins give one field two spellings of one type', () => {
  it('reads the types as written, so "vec3" and its alias "vec3f" differ', () => {
    bothRefuse(
      `"use typeshade";
class S {
  pos: vec3;
}
function A<TBase extends AnyClass>(Base: TBase) {
  return class extends Base {
    v: vec3;
  };
}
function B<TBase extends AnyClass>(Base: TBase) {
  return class extends Base {
    v: vec3f;
  };
}
class D extends B(A(S)) {
  mass: f32;
}
@fragment export function fs(): vec4 {
  return vec4(1.);
}
`,
      'TS8099',
      '"D" gets the field "v" twice through its mixins, written "vec3" in one and "vec3f" in another. One of them decides the layout, and picking either silently would change what the other\'s code reads. Give them one type, or two names.',
    );
  });
});
