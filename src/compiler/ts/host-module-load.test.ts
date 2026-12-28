// Verifies: Rule 11.10, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { hostFace, type HostFace } from './host-face.js';
import { packModule } from './pack.js';

const SOURCE = `"use typeshade";
@vertex export function corner(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i), 0., 0., 1.);
}
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
export function twice(x: f32): f32 { return x * 2.; }
`;
const FILE = '/app/scene.shade.ts';
const NAMES = { loadModule: './scene?load', loadGlModule: './scene?load-gl' };
const face = (options: object = NAMES, source = SOURCE): HostFace =>
  hostFace(source, { fileName: FILE, ...options });

const VERSION = '#version 300 es';
const exported = (code: string): string =>
  code.split('\n').find((line) => line.startsWith('export default '))!;
const argumentsOf = (code: string, name: string): unknown[] => {
  const call = exported(code).replace(/^export default (?:\/\*#__PURE__\*\/ )?|;$/g, '');
  const given: unknown[] = [];
  const run = new Function('__ts_rt', '__ts_load', `return ${call.replace('import(', '(')};`);
  run({ [name]: (...args: unknown[]) => given.push(...args) }, 'the load form');
  return given;
};

describe('the texts of the load form (change 0223)', () => {
  it('writes the whole manifest, and no other module, when the host names no module for it', () => {
    for (const options of [{}, { loadModule: './a' }, { loadGlModule: './b' }]) {
      const whole = face(options);
      expect(whole.load).toBeUndefined();
      expect(whole.loadGl).toBeUndefined();
      expect(whole.code).toBe(face({}).code!);
      expect(whole.code).not.toMatch(/wholeForm|loadForm/);
    }
  });

  it('divides the manifest: the load form, its gl, and the two fields that the module fills in', () => {
    const { code, load, loadGl } = face();
    const pack = packModule(bothTake(SOURCE).result.module!);
    const plain = JSON.parse(exported(face({}).code!).slice('export default '.length, -1)) as {
      gl: unknown;
      glsl: unknown;
    };
    expect(Object.keys(plain)).toEqual(expect.arrayContaining(Object.keys(pack)));
    const [light, file, importGl] = argumentsOf(load!, 'loadForm') as [
      object,
      string,
      () => string,
    ];
    expect(light).toEqual({ ...plain, gl: 0, glsl: 0 });
    expect(Object.keys(light)).toEqual(Object.keys(plain));
    expect(file).toBe('scene.shade.ts');
    expect(importGl()).toBe('./scene?load-gl');
    expect(load).not.toContain(VERSION);
    expect(JSON.parse(loadGl!.slice('export default '.length, -2))).toEqual(plain.gl);
    expect(code).toContain('import __ts_load from "./scene?load";');
    expect(argumentsOf(code!, 'wholeForm')).toEqual([
      'the load form',
      { gl: plain.gl, glsl: plain.glsl },
    ]);
  });

  it('marks both calls pure, so that a bundler drops the manifest that nobody reads', () => {
    const { code, load } = face();
    expect(exported(code!)).toStartWith('export default /*#__PURE__*/ __ts_rt.wholeForm(');
    expect(exported(load!)).toStartWith('export default /*#__PURE__*/ __ts_rt.loadForm(');
  });
});
