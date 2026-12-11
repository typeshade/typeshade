const HEADER = `"use typeshade";
declare const st: storage<f32[]>;
`;

const PAIR_VERTEX = (field: string): string => `interface VsOut {
  pos: builtin<"position">;
  ${field}: location<0, f32>;
}
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i) * 0.5;
  return { pos: vec4(x, x, 0., 1.), ${field}: x };
}
`;

const INVARIANT_LOOP = (v: string): string =>
  `let acc = ${v}; for (let j = 0; j < 3; j++) { acc += st[2] * st[3] * f32(j); } return acc + st[2] * st[3];`;

export const TEMPORARY_NAMES = ['_cse0', '_lc0', '_licm0', '_gv0'] as const;

export const TEMPORARY_NAME_SOURCES: readonly { readonly id: string; readonly source: string }[] =
  TEMPORARY_NAMES.flatMap((name) => [
    {
      id: `temporary-names/${name} entry parameter`,
      source: `${HEADER}${PAIR_VERTEX(name)}@fragment export function fs(${name}: location<0, f32>): vec4 { return vec4(${name} + st[2] * st[3], st[2] * st[3], 0., 1.); }
`,
    },
    {
      id: `temporary-names/${name} helper parameter`,
      source: `${HEADER}function g(${name}: f32): f32 { ${INVARIANT_LOOP(name)} }
${PAIR_VERTEX('uv')}@fragment export function fs(uv: location<0, f32>): vec4 { return vec4(g(uv) + g(0.5), 0., 0., 1.); }
`,
    },
    {
      id: `temporary-names/${name} module constant`,
      source: `${HEADER}const ${name} = 0.25;
${PAIR_VERTEX('uv')}@fragment export function fs(uv: location<0, f32>): vec4 { return vec4(${name} + st[2] * st[3], st[2] * st[3], uv, 1.); }
`,
    },
    {
      id: `temporary-names/${name} vertex input`,
      source: `${HEADER}interface VsOut {
  pos: builtin<"position">;
  q: location<0, f32>;
}
@vertex export function vs(i: builtin<"vertex_index">, ${name}: location<0, f32>): VsOut { return { pos: vec4(f32(i), 0., 0., 1.), q: ${name} + st[2] * st[3] + st[2] * st[3] }; }
@fragment export function fs(q: location<0, f32>): vec4 { return vec4(q, 0., 0., 1.); }
`,
    },
  ]).concat([
    {
      id: 'temporary-names/_dst module constant returned into locals',
      source: `"use typeshade";
interface Hit { a: f32; b: f32; }
const _dst: Hit = { a: 0.25, b: 0.5 };
function probe(x: f32): Hit { if (x > 1.) { return _dst; } return { a: 0, b: 0 }; }
${PAIR_VERTEX('uv')}@fragment export function fs(uv: location<0, f32>): vec4 {
  let h: Hit = probe(uv + 2.);
  let g: Hit = probe(uv + 3.);
  return vec4(h.a + g.a, h.b + g.b, 0., 1.);
}
`,
    },
  ]);
