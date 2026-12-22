import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';

const SHAPES: ReadonlyArray<readonly [string, string, number, number | null]> = [
  [
    'classfield/1/useloop/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; const v1 = new C(); for (let i = 0; i < 3; i++) { s += v1.a[1][2]; }  const t = s; return vec4(t, 0., 0., 1.); }\n',
    3929,
    3992,
  ],
  [
    'classfield/1/useloop/vec4/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<vec4<f32>, 20000>; constructor() {} }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; const v1 = new C(); for (let i = 0; i < 3; i++) { s += v1.a[3].x; }  const t = s; return vec4(t, 0., 0., 1.); }\n',
    140317,
    140395,
  ],
  [
    'classmethod/1/straight/nest/vf',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; const v1 = new C(); s += v1.get(1.);  const t = s; return vec4(t, 0., 0., 1.); }\n@vertex export function vs(): vec4<f32> { let s = 0.; const v1 = new C(); s += v1.get(1.);  const t = s; return vec4(t, 0., 0., 1.); }\n',
    4269,
    7981,
  ],
  [
    'classmethod/2/straight/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; const v1 = new C(); const v2 = new C(); s += v1.get(1.); s += v2.get(2.);  const t = s; return vec4(t, 0., 0., 1.); }\n',
    4125,
    7919,
  ],
  [
    'classmethod/2/straight/nest/vf',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; const v1 = new C(); const v2 = new C(); s += v1.get(1.); s += v2.get(2.);  const t = s; return vec4(t, 0., 0., 1.); }\n@vertex export function vs(): vec4<f32> { let s = 0.; const v1 = new C(); const v2 = new C(); s += v1.get(1.); s += v2.get(2.);  const t = s; return vec4(t, 0., 0., 1.); }\n',
    4341,
    8055,
  ],
  [
    'classmethod/2/straight/nest/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\n\n@compute([1]) export function k(): void { let s = 0.; const v1 = new C(); const v2 = new C(); s += v1.get(1.); s += v2.get(2.);  const t = s; out[0] = t; }\n',
    4159,
    null,
  ],
  [
    'classmethod/2/if/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; if (n > 1) { const v1 = new C(); s += v1.get(1.); } else { const v2 = new C(); s += v2.get(2.); }  const t = s; return vec4(t, 0., 0., 1.); }\n',
    4161,
    8017,
  ],
  [
    'classmethod/2/if/nest/vf',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; if (n > 1) { const v1 = new C(); s += v1.get(1.); } else { const v2 = new C(); s += v2.get(2.); }  const t = s; return vec4(t, 0., 0., 1.); }\n@vertex export function vs(): vec4<f32> { let s = 0.; if (n > 1) { const v1 = new C(); s += v1.get(1.); } else { const v2 = new C(); s += v2.get(2.); }  const t = s; return vec4(t, 0., 0., 1.); }\n',
    4413,
    8251,
  ],
  [
    'classmethod/2/helper/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\nfunction w(): f32 { let s = 0.; const v1 = new C(); const v2 = new C(); s += v1.get(1.); s += v2.get(2.);  return s; }\n@fragment export function fs(): vec4<f32> { const t = w(); return vec4(t, 0., 0., 1.); }\n',
    4141,
    7935,
  ],
  [
    'classmethod/2/helper/nest/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\nfunction w(): f32 { let s = 0.; const v1 = new C(); const v2 = new C(); s += v1.get(1.); s += v2.get(2.);  return s; }\n@compute([1]) export function k(): void { const t = w(); out[0] = t; }\n',
    4175,
    null,
  ],
  [
    'classmethod/3/straight/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; const v1 = new C(); const v2 = new C(); const v3 = new C(); s += v1.get(1.); s += v2.get(2.); s += v3.get(3.);  const t = s; return vec4(t, 0., 0., 1.); }\n',
    4152,
    7945,
  ],
  [
    'classmethod/3/straight/nest/vf',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; const v1 = new C(); const v2 = new C(); const v3 = new C(); s += v1.get(1.); s += v2.get(2.); s += v3.get(3.);  const t = s; return vec4(t, 0., 0., 1.); }\n@vertex export function vs(): vec4<f32> { let s = 0.; const v1 = new C(); const v2 = new C(); const v3 = new C(); s += v1.get(1.); s += v2.get(2.); s += v3.get(3.);  const t = s; return vec4(t, 0., 0., 1.); }\n',
    4395,
    8109,
  ],
  [
    'classmethod/3/straight/nest/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\n\n@compute([1]) export function k(): void { let s = 0.; const v1 = new C(); const v2 = new C(); const v3 = new C(); s += v1.get(1.); s += v2.get(2.); s += v3.get(3.);  const t = s; out[0] = t; }\n',
    4186,
    null,
  ],
  [
    'classmethod/3/if/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; if (n > 1) { const v1 = new C(); const v2 = new C(); s += v1.get(1.); s += v2.get(2.); } else { const v3 = new C(); s += v3.get(3.); }  const t = s; return vec4(t, 0., 0., 1.); }\n',
    4190,
    8045,
  ],
  [
    'classmethod/3/if/nest/vf',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; if (n > 1) { const v1 = new C(); const v2 = new C(); s += v1.get(1.); s += v2.get(2.); } else { const v3 = new C(); s += v3.get(3.); }  const t = s; return vec4(t, 0., 0., 1.); }\n@vertex export function vs(): vec4<f32> { let s = 0.; if (n > 1) { const v1 = new C(); const v2 = new C(); s += v1.get(1.); s += v2.get(2.); } else { const v3 = new C(); s += v3.get(3.); }  const t = s; return vec4(t, 0., 0., 1.); }\n',
    4471,
    8309,
  ],
  [
    'classmethod/3/helper/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\nfunction w(): f32 { let s = 0.; const v1 = new C(); const v2 = new C(); const v3 = new C(); s += v1.get(1.); s += v2.get(2.); s += v3.get(3.);  return s; }\n@fragment export function fs(): vec4<f32> { const t = w(); return vec4(t, 0., 0., 1.); }\n',
    4172,
    7965,
  ],
  [
    'classmethod/3/helper/nest/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nclass C { a: array<array<f32, 300>, 300>; constructor() {} get(k: f32): f32 { return this.a[1][2] + k; } }\nfunction w(): f32 { let s = 0.; const v1 = new C(); const v2 = new C(); const v3 = new C(); s += v1.get(1.); s += v2.get(2.); s += v3.get(3.);  return s; }\n@compute([1]) export function k(): void { const t = w(); out[0] = t; }\n',
    4206,
    null,
  ],
  [
    'argument/2/helper/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction h(a: array<array<f32, 300>, 300>): f32 { return a[1][2] + 3.; }\nfunction w(): f32 { let s = 0.;  s += h(array<array<f32, 300>, 300>()); s += h(array<array<f32, 300>, 300>());  return s; }\n@fragment export function fs(): vec4<f32> { const t = w(); return vec4(t, 0., 0., 1.); }\n',
    3912,
    4018,
  ],
  [
    'argument/2/helper/nest/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nfunction h(a: array<array<f32, 300>, 300>): f32 { return a[1][2] + 3.; }\nfunction w(): f32 { let s = 0.;  s += h(array<array<f32, 300>, 300>()); s += h(array<array<f32, 300>, 300>());  return s; }\n@compute([1]) export function k(): void { const t = w(); out[0] = t; }\n',
    3946,
    null,
  ],
  [
    'argument/2/helper/vec4/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction h(a: array<vec4<f32>, 20000>): f32 { return a[3].x + 3.; }\nfunction w(): f32 { let s = 0.;  s += h(array<vec4<f32>, 20000>()); s += h(array<vec4<f32>, 20000>());  return s; }\n@fragment export function fs(): vec4<f32> { const t = w(); return vec4(t, 0., 0., 1.); }\n',
    140304,
    140421,
  ],
  [
    'argument/2/helper/vec4/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nfunction h(a: array<vec4<f32>, 20000>): f32 { return a[3].x + 3.; }\nfunction w(): f32 { let s = 0.;  s += h(array<vec4<f32>, 20000>()); s += h(array<vec4<f32>, 20000>());  return s; }\n@compute([1]) export function k(): void { const t = w(); out[0] = t; }\n',
    140338,
    null,
  ],
  [
    'argument/3/helper/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction h(a: array<array<f32, 300>, 300>): f32 { return a[1][2] + 3.; }\nfunction w(): f32 { let s = 0.;  s += h(array<array<f32, 300>, 300>()); s += h(array<array<f32, 300>, 300>()); s += h(array<array<f32, 300>, 300>());  return s; }\n@fragment export function fs(): vec4<f32> { const t = w(); return vec4(t, 0., 0., 1.); }\n',
    3930,
    4036,
  ],
  [
    'argument/3/helper/nest/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nfunction h(a: array<array<f32, 300>, 300>): f32 { return a[1][2] + 3.; }\nfunction w(): f32 { let s = 0.;  s += h(array<array<f32, 300>, 300>()); s += h(array<array<f32, 300>, 300>()); s += h(array<array<f32, 300>, 300>());  return s; }\n@compute([1]) export function k(): void { const t = w(); out[0] = t; }\n',
    3964,
    null,
  ],
  [
    'argument/3/helper/vec4/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction h(a: array<vec4<f32>, 20000>): f32 { return a[3].x + 3.; }\nfunction w(): f32 { let s = 0.;  s += h(array<vec4<f32>, 20000>()); s += h(array<vec4<f32>, 20000>()); s += h(array<vec4<f32>, 20000>());  return s; }\n@fragment export function fs(): vec4<f32> { const t = w(); return vec4(t, 0., 0., 1.); }\n',
    140322,
    140439,
  ],
  [
    'argument/3/helper/vec4/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nfunction h(a: array<vec4<f32>, 20000>): f32 { return a[3].x + 3.; }\nfunction w(): f32 { let s = 0.;  s += h(array<vec4<f32>, 20000>()); s += h(array<vec4<f32>, 20000>()); s += h(array<vec4<f32>, 20000>());  return s; }\n@compute([1]) export function k(): void { const t = w(); out[0] = t; }\n',
    140356,
    null,
  ],
  [
    'return/1/straight/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction g(): array<array<f32, 300>, 300> { return array<array<f32, 300>, 300>(); }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; const v1 = g(); s += v1[1][2];  const t = s; return vec4(t, 0., 0., 1.); }\n',
    3897,
    3984,
  ],
  [
    'return/1/straight/nest/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nfunction g(): array<array<f32, 300>, 300> { return array<array<f32, 300>, 300>(); }\n\n@compute([1]) export function k(): void { let s = 0.; const v1 = g(); s += v1[1][2];  const t = s; out[0] = t; }\n',
    3931,
    null,
  ],
  [
    'return/1/straight/vec4/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction g(): array<vec4<f32>, 20000> { return array<vec4<f32>, 20000>(); }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; const v1 = g(); s += v1[3].x;  const t = s; return vec4(t, 0., 0., 1.); }\n',
    140285,
    140383,
  ],
  [
    'return/1/straight/vec4/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nfunction g(): array<vec4<f32>, 20000> { return array<vec4<f32>, 20000>(); }\n\n@compute([1]) export function k(): void { let s = 0.; const v1 = g(); s += v1[3].x;  const t = s; out[0] = t; }\n',
    140319,
    null,
  ],
  [
    'return/1/if/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction g(): array<array<f32, 300>, 300> { return array<array<f32, 300>, 300>(); }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; if (n > 1) { const v1 = g(); s += v1[1][2]; }  const t = s; return vec4(t, 0., 0., 1.); }\n',
    3924,
    4073,
  ],
  [
    'return/1/if/vec4/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction g(): array<vec4<f32>, 20000> { return array<vec4<f32>, 20000>(); }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; if (n > 1) { const v1 = g(); s += v1[3].x; }  const t = s; return vec4(t, 0., 0., 1.); }\n',
    140312,
    140472,
  ],
  [
    'return/1/helper/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction g(): array<array<f32, 300>, 300> { return array<array<f32, 300>, 300>(); }\nfunction w(): f32 { let s = 0.; const v1 = g(); s += v1[1][2];  return s; }\n@fragment export function fs(): vec4<f32> { const t = w(); return vec4(t, 0., 0., 1.); }\n',
    3917,
    4004,
  ],
  [
    'return/1/helper/nest/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nfunction g(): array<array<f32, 300>, 300> { return array<array<f32, 300>, 300>(); }\nfunction w(): f32 { let s = 0.; const v1 = g(); s += v1[1][2];  return s; }\n@compute([1]) export function k(): void { const t = w(); out[0] = t; }\n',
    3951,
    null,
  ],
  [
    'return/1/helper/vec4/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction g(): array<vec4<f32>, 20000> { return array<vec4<f32>, 20000>(); }\nfunction w(): f32 { let s = 0.; const v1 = g(); s += v1[3].x;  return s; }\n@fragment export function fs(): vec4<f32> { const t = w(); return vec4(t, 0., 0., 1.); }\n',
    140305,
    140403,
  ],
  [
    'return/1/helper/vec4/compute',
    '"use typeshade";\ndeclare const n: uniform<i32>;\ndeclare const out: storage<array<f32, 4>, "read_write">;\nfunction g(): array<vec4<f32>, 20000> { return array<vec4<f32>, 20000>(); }\nfunction w(): f32 { let s = 0.; const v1 = g(); s += v1[3].x;  return s; }\n@compute([1]) export function k(): void { const t = w(); out[0] = t; }\n',
    140339,
    null,
  ],
  [
    'return/1/useloop/nest/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction g(): array<array<f32, 300>, 300> { return array<array<f32, 300>, 300>(); }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; const v1 = g(); for (let i = 0; i < 3; i++) { s += v1[1][2]; }  const t = s; return vec4(t, 0., 0., 1.); }\n',
    3931,
    4025,
  ],
  [
    'return/1/useloop/vec4/frag',
    '"use typeshade";\ndeclare const n: uniform<i32>;\nfunction g(): array<vec4<f32>, 20000> { return array<vec4<f32>, 20000>(); }\n\n@fragment export function fs(): vec4<f32> { let s = 0.; const v1 = g(); for (let i = 0; i < 3; i++) { s += v1[3].x; }  const t = s; return vec4(t, 0., 0., 1.); }\n',
    140317,
    140422,
  ],
];

describe('a program that was once larger than before is no larger now (C1, a sweep of site, count, control, element and stage)', () => {
  it.each(SHAPES)('%s', (_id, source, wgslBefore, glslBefore) => {
    const { result } = bothTake(source);
    expect(result.wgsl!.length).toBeLessThanOrEqual(wgslBefore);
    if (glslBefore !== null)
      expect(result.glsl!.vertex.length + result.glsl!.fragment.length).toBeLessThanOrEqual(
        glslBefore,
      );
  });
});
