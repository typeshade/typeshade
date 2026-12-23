const PROGRAM = (name: string, type: string, run: string): string => `"use typeshade";
declare const ${name}: storage<${type}, "read">;
${run}
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  return { pos: vec4(run(f32(vi)), 0., 0., 1.), uv: vec2(0., 0.) };
}
@fragment export function fs(v: VsOut): location<0, vec4> { return vec4(run(v.uv.x), 0., 0., 1.); }
`;

export const STORAGE_COPY_SOURCES: readonly { readonly id: string; readonly source: string }[] = [
  {
    id: 'storage-copies/a constant copy',
    source: PROGRAM(
      'B',
      'array<f32, 4>',
      'function run(x: f32): f32 { const c = B.slice(); let s = c[u32(x)]; for (const v of c) { s += v; } return s; }',
    ),
  },
  {
    id: 'storage-copies/a written copy of vectors',
    source: PROGRAM(
      'B',
      'array<vec3, 40>',
      'function run(x: f32): f32 { let c = B.slice(); c[1].x = x; return c[u32(x)].x + B[1].y; }',
    ),
  },
  {
    id: 'storage-copies/a copy handed to a function that writes it',
    source: PROGRAM(
      'B',
      'array<u32, 4>',
      'function put(b: array<u32, 4>, i: u32): f32 { b[0] = b[0] + 5; return f32(b[i % 4] + b[0]); }\nfunction run(x: f32): f32 { return put(B.slice(), u32(x)); }',
    ),
  },
  {
    id: 'storage-copies/a binding named like the counter of the copy',
    source: PROGRAM(
      'i',
      'array<i32, 40>',
      'function run(x: f32): f32 { let c = i.slice(); c[1] = i32(x); return f32(c[u32(x) % 40]); }',
    ),
  },
];
