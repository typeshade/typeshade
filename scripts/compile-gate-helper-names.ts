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

const HELPER_NAMES = [
  { name: '_mod_f32', use: (n: string): string => `mod(sin(${n}), 0.5)` },
  { name: '_smoothstep_f32', use: (n: string): string => `smoothstep(st[0], st[1], ${n})` },
] as const;

export const HELPER_NAME_SOURCES: readonly { readonly id: string; readonly source: string }[] =
  HELPER_NAMES.flatMap(({ name, use }) => [
    {
      id: `helper-names/${name} local`,
      source: `${HEADER}${PAIR_VERTEX('uv')}@fragment export function fs(uv: location<0, f32>): vec4 { let ${name} = st[2] + uv; return vec4(${use(name)} + ${name}, 0., 0., 1.); }
`,
    },
    {
      id: `helper-names/${name} helper parameter`,
      source: `${HEADER}function g(${name}: f32): f32 { return ${use(name)} + ${name}; }
${PAIR_VERTEX('uv')}@fragment export function fs(uv: location<0, f32>): vec4 { return vec4(g(uv) + g(0.5), 0., 0., 1.); }
`,
    },
    {
      id: `helper-names/${name} entry parameter`,
      source: `${HEADER}${PAIR_VERTEX(name)}@fragment export function fs(${name}: location<0, f32>): vec4 { return vec4(${use(name)} + ${name}, 0., 0., 1.); }
`,
    },
  ]);
