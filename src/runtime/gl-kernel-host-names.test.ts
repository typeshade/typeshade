// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { hostFace } from '../compiler/ts/host-face.js';
import { onWebgl2, type KernelGlLoop } from '../core/host-kernel-gl.js';
import { GL_DISPATCH, GL_START } from '../core/gl-host-uniforms.js';
import { GLSL_HOST_UNIFORMS, GLSL_WRITER_GLOBALS } from '../core/reserved-words.js';
import { bothTake } from '../testing/both-halves.js';
import { recordingGl } from './testing/gl-names-fixtures.js';

const kernel = (use: string): string => `export function k(a: f32[], out: f32[]): void {
  for (let i = 0; i < out.length; i++) { out[i] = ${use}; }
}`;

const SHAPES: Record<string, (name: string) => string> = {
  const: (n) => `const ${n}: f32 = 3.;\n${kernel(`a[i] * ${n}`)}`,
  helper: (n) => `function ${n}(x: f32): f32 { return x * 2. + 1.; }\n${kernel(`${n}(a[i])`)}`,
  struct: (n) =>
    `interface ${n} { v: f32; }\nfunction f(e: ${n}): f32 { return e.v + 1.; }\n${kernel(`f({ v: a[i] * 2. })`)}`,
  local: (n) =>
    `export function k(a: f32[], out: f32[]): void {\n  for (let i = 0; i < out.length; i++) { let ${n} = a[i] * 2.; out[i] = ${n} + 1.; }\n}`,
  var: (n) => `let ${n}: vec4<u32> = vec4<u32>(1, 2, 3, 4);\n${kernel('a[i] * 3.')}`,
  'var-f32': (n) => `let ${n}: f32 = 3.;\n${kernel('a[i] * 3.')}`,
  'array-parameter': (n) =>
    `export function k(${n}: f32[], out: f32[]): void {\n  for (let i = 0; i < out.length; i++) { out[i] = ${n}[i] * 2.; }\n}`,
  'scalar-parameter': (n) =>
    `export function k(a: f32[], out: f32[], ${n}: f32): void {\n  for (let i = 0; i < out.length; i++) { out[i] = a[i] * ${n}; }\n}`,
  none: () => kernel('a[i] * 3.'),
};

function loopOf(source: string): KernelGlLoop {
  const program = `"use typeshade";\n${source}`;
  bothTake(program);
  const face = hostFace(program, { fileName: '/app/k.shade.ts' });
  const kernel = face.exports?.find((e) => e.kind === 'kernel');
  if (kernel?.kind !== 'kernel') throw new Error('k is not a kernel export');
  const loop = kernel.face.gl?.loops[0];
  if (loop === undefined) throw new Error(`no WebGL2 plan: ${String(kernel.face.noWebgl2)}`);
  return loop as KernelGlLoop;
}

describe('the host-addressed names of a WebGL2 kernel are one list (Rule 3.2)', () => {
  it('holds the dispatch uniform and the start uniform among the names the writer owns', () => {
    expect(GL_DISPATCH).toBe('_dispatch');
    expect(GL_START).toBe('_start');
    expect(GLSL_HOST_UNIFORMS.has(GL_DISPATCH)).toBe(true);
    expect(GLSL_HOST_UNIFORMS.has(GL_START)).toBe(true);
    expect(GLSL_WRITER_GLOBALS.has(GL_START)).toBe(true);
  });

  for (const [shape, write] of Object.entries(SHAPES)) {
    for (const name of [GL_DISPATCH, GL_START]) {
      if (shape === 'none' && name === GL_START) continue;
      if (shape === 'scalar-parameter' && name === GL_START) continue;
      it(`a module ${shape} named ${name}: the program declares the names the host sets`, () => {
        const loop = loopOf(write(shape === 'none' ? 'unused' : name));
        expect(loop.glsl).toContain(`uniform uvec4 ${GL_DISPATCH};`);
        expect(loop.glsl).toContain(`uniform uint ${GL_START};`);
        expect(loop.glsl).toContain(`${GL_DISPATCH}.x`);
        expect(loop.glsl).not.toContain(`${GL_DISPATCH}_.x`);
        if (shape === 'const') expect(loop.glsl).toContain(`${name}_`);
        if (shape === 'local') expect(loop.glsl).toContain(`float ${name}_ = `);
        const { gl, calls } = recordingGl();
        const arrays = new Map<string, unknown>([
          ['a', new Float32Array([1, 2, 3])],
          ['out', new Float32Array(3)],
          [name, new Float32Array(3)],
        ]);
        onWebgl2(gl, loop, arrays, new Map([[name, 2]]), 0, 1, 3);
        expect(calls).toContainEqual(['getUniformLocation', [expect.anything(), GL_DISPATCH]]);
        expect(calls).toContainEqual(['getUniformLocation', [expect.anything(), GL_START]]);
        expect(calls).toContainEqual(['uniform4uiv', [{ at: GL_DISPATCH }, [3, 3, 0, 0]]]);
        expect(calls).toContainEqual(['uniform1uiv', [{ at: GL_START }, [0]]]);
      });
    }
  }

  it('a program without the shape declares no respelled dispatch uniform', () => {
    const glsl = loopOf(SHAPES.none!('unused')).glsl;
    expect(glsl).not.toContain('_dispatch_');
    expect(glsl).not.toContain('_start_');
  });
});
