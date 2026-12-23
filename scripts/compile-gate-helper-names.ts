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

const OVERRIDE_NAMES = [
  { name: 'x', use: 'pos.x' },
  { name: 'xy', use: 'length(pos.xy)' },
  { name: 'a', use: 'f32(i32(pos.x) / i32(pos.y))' },
  { name: 's', use: 'f32(firstLeadingBit(u32(pos.x)))' },
  { name: 'i', use: 'st[1]' },
  { name: 'hi', use: 'f32(sqrt(f64(pos.x)))' },
  { name: 'location', use: 'pos.y' },
  { name: 'df64_gain', use: 'f32(sqrt(f64(pos.x)))' },
  { name: 'c0', use: 'f32((mat2x2<f64>(1., 0., 0., 1.) * vec2<f64>(f64(pos.x), f64(pos.y))).x)' },
  { name: 'defined', use: 'pos.y' },
  { name: 'GL_ES', use: 'pos.y' },
  { name: 'pos', use: 'pos.y' },
] as const;

export const OVERRIDE_NAME_SOURCES: readonly { readonly id: string; readonly source: string }[] =
  OVERRIDE_NAMES.map(({ name, use }) => ({
    id: `helper-names/override ${name}`,
    source: `${HEADER}const ${name}: override<f32> = 0.5;
function read(): f32 { return ${name}; }
@vertex export function vs(vi: builtin<"vertex_index">): vec4 {
  const c = f32(vi);
  return vec4(c, c * read(), 0., 1.);
}
@fragment export function fs(pos: builtin<"position">): vec4 { return vec4(${use}, read(), 0., 1.); }
`,
  }));
