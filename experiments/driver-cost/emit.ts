import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { compile } from '../../src/compiler.js';

const HEAD = `"use typeshade";
class U { steps: i32; res: vec2; k: f32; }
declare const u: uniform<U>;
`;
const HELPER = `function resolveColour(v: vec3, m: f32): vec3 {
  let c = v;
  if (m > 0.5) { c = c * sin(c.x * u.k) + cos(c.y); } else if (m > 0.4) { c = c.zyx * exp(c.z); } else { c = abs(c) ** vec3(2.2); }
  const l = dot(c, vec3(0.2, 0.7, 0.1));
  if (l > 1.) { return mix(c, vec3(l), 0.3) / l; }
  for (let i = 0; i < 12; i++) { c = c * 0.9 + sin(c.yzx * f32(i)); }
  return clamp(c, vec3(0.), vec3(1.));
}
`;
const START = '  let a = vec3(pos.xy * u.k, u.k);\n';
const L264 =
  '  for (let i = 0; i < 264; i++) { a = a + resolveColour(a * f32(i), a.x); if (a.x > 9.) { break; } }\n';
const CALLS =
  '  a = a + resolveColour(a.yzx, 0.1) + resolveColour(a.zyx, 0.45) + resolveColour(a.xxy, 0.7);\n';
const L2000 = '  for (let i = 0; i < 2000; i++) { a = a * 0.99 + sin(a); }\n';
const program = (body: string, helper = HELPER): string =>
  `${HEAD}${helper}@fragment
export function fs(pos: builtin<"position">): vec4 {
${START}${body}  return vec4(a, 1.);
}
`;

const sources: Record<string, string> = {
  replica: program(L264 + CALLS + L2000),
  'replica-without-line-17-loop-264': program(CALLS + L2000),
  'replica-without-line-18-calls': program(L264 + L2000),
  'replica-without-line-19-loop-2000': program(L264 + CALLS),
  'replica-empty': program(''),
};

const gallery = 'examples/gallery';
for (const dir of readdirSync(gallery)) {
  let files: string[];
  try {
    files = readdirSync(join(gallery, dir)).filter((f) => f.endsWith('.shade.ts'));
  } catch {
    continue;
  }
  for (const file of files)
    sources[`gallery-${basename(file, '.shade.ts')}`] = readFileSync(
      join(gallery, dir, file),
      'utf8',
    );
}

const out = process.argv[2] ?? 'driver-cost-out';
mkdirSync(out, { recursive: true });
const programs = [];
const skipped = [];
for (const [name, source] of Object.entries(sources)) {
  const r = compile(source);
  const fragment = r.glsl?.fragment ?? '';
  if (r.wgsl === undefined || !fragment.includes('void main')) {
    skipped.push(name);
    continue;
  }
  const vertex = r.glsl?.vertex ?? '';
  programs.push({
    name,
    wgsl: r.wgsl,
    fragment,
    vertex: vertex.includes('void main') ? vertex : null,
  });
}
writeFileSync(join(out, 'programs.json'), JSON.stringify(programs, null, 1));
console.log(`${programs.length} programs, ${skipped.length} without a GLSL fragment from one file`);
