// Change 0176: the `glsl.library` text of a module with no entry, pasted into a host shader that
// declares the two precision lines of the host's contract. The compile gate judges each program
// on WebGL2 (compile and link) and the module's WGSL on Tint.
import { compile } from '../src/compiler/ts/compile.js';
import { emitModule } from '../src/core/backends/wgsl.js';

export const HOST_HEADER = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const HOST_VERTEX = '#version 300 es\nvoid main() { gl_Position = vec4(0.0); }\n';

const SOURCES: readonly { id: string; source: string; main: string }[] = [
  {
    id: 'glsl-library/under',
    source: `"use typeshade";
export function under(acc: vec4, c: vec4): vec4 {
  return acc + (1. - acc.a) * c;
}
`,
    main: 'out vec4 o;\nvoid main() { o = under(vec4(0.0), vec4(1.0)); }\n',
  },
  {
    id: 'glsl-library/usampler',
    source: `"use typeshade";
declare const ids: texture_2d<u32>;
export function pick(p: vec2i): vec4 {
  const v = textureLoad(ids, p, 0);
  return vec4(f32(v.x), 0., 0., 1.);
}
`,
    main: 'out vec4 o;\nvoid main() { o = pick(ivec2(0, 0)); }\n',
  },
  {
    id: 'glsl-library/run-time-start',
    source: `"use typeshade";
const C = 1. / 0.;
let K: f32 = C;
export function level(): f32 { return K; }
export function raise(): void { K += 1.; }
`,
    main: 'out vec4 o;\nvoid main() { raise(); o = vec4(level()); }\n',
  },
];

export interface LibraryCase {
  readonly id: string;
  readonly wgsl: string;
  readonly vertex: string;
  readonly fragment: string;
}

export function glslLibraryCases(): LibraryCase[] {
  return SOURCES.map(({ id, source, main }) => {
    const c = compile(source, { fileName: 'glsl-library.shade.ts' });
    const errors = c.diagnostics.filter((d) => d.category === 'error');
    if (errors.length > 0)
      throw new Error(`compile-gate: ${id} does not compile: ${errors[0]!.message}`);
    const library = c.glsl?.library;
    if (library === undefined) throw new Error(`compile-gate: ${id} has no glsl.library`);
    return {
      id,
      wgsl: emitModule(c.module),
      vertex: HOST_VERTEX,
      fragment: `${HOST_HEADER}${library}\n${main}`,
    };
  });
}
