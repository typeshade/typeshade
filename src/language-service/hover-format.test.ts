// Verifies: Rule 12.7

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';

const SOURCE = `"use typeshade";
/**
 * Shades a colour.
 * @param c the base colour
 * @returns the shaded colour
 * @see {@link https://example.test/shade | The shading note}
 */
function shade(c: vec3): vec3 { return c * 0.5; }
@fragment export function fs(uv: location<0, vec2>, pos: builtin<"position">): vec4 {
  const n = normalize(vec3(uv, 1.));
  const d = dot(n, n);
  const m = mix(n, n, 0.5);
  const s = Math.sin(d);
  const k = clamp(d, 0., 1.);
  const t: vec2 = pos.xy;
  return vec4(shade(m) * s * k * TAU, t.x);
}
`;

const halves = bothTake(SOURCE);
const hover = (needle: string): string => halves.hover(needle) ?? '';
const firstLine = (needle: string): string => hover(needle).split('\n')[1]!;
const fence = (line: string): string => `\`\`\`ts\n${line}\n\`\`\``;
const see = (text: string, url: string): string => `*@see* — [${text}](${url})`;
const wgsl = (anchor: string): string =>
  see('WGSL specification', `https://gpuweb.github.io/gpuweb/wgsl/#${anchor}`);
const reference = (path: string): string =>
  see('TypeShade reference', `https://typeshade.dev/reference/${path}/`);

describe('the hover of a name at the example program', () => {
  it('shows the selected form of a builtin at a call, with its tags in written order', () => {
    expect(hover('normalize(vec3')).toBe(
      [
        fence('function normalize(v: vec3): vec3'),
        "Returns a unit vector in the same direction as `v`, computed by dividing each component by the vector's length. For the zero vector the GPU result is undefined, and the CPU oracle returns NaN in each component.",
        '*@typeParam* `V` — The vector type of `v`: `vec2`, `vec3` or `vec4`, or a vector of `f64`.',
        '*@param* `v` — The vector to normalize. It is not the zero vector. Its type is `vec2`, `vec3` or `vec4`, or a vector of `f64`. WGSL names it `e`.',
        '*@returns* — The unit vector in the direction of `v`. Its type is that of `v`.',
        wgsl('normalize-builtin'),
        reference('functions/normalize'),
      ].join('\n\n'),
    );
  });

  it('shows the compiler types of the arguments of a constructor', () => {
    expect(firstLine('vec3(uv')).toBe('function vec3(xy: vec2, z: f32): vec3');
    expect(hover('vec3(uv')).toContain('*@param* `xy`');
    expect(hover('vec3(uv')).toContain(reference('functions/vec3'));
  });

  it('shows the form of dot, of mix and of clamp that the compiler selects', () => {
    expect(firstLine('dot(n')).toBe('function dot(a: vec3, b: vec3): f32');
    expect(firstLine('mix(n')).toBe('function mix(a: vec3, b: vec3, t: f32): vec3');
    expect(firstLine('clamp(d')).toBe('function clamp(x: f32, low: f32, high: f32): f32');
    expect(hover('clamp(d')).toContain(wgsl('clamp'));
  });

  it('shows the tags of the author, in the author’s order', () => {
    expect(hover('shade(m')).toBe(
      [
        fence('function shade(c: vec3): vec3'),
        'Shades a colour.',
        '*@param* `c` — the base colour',
        '*@returns* — the shaded colour',
        see('The shading note', 'https://example.test/shade'),
      ].join('\n\n'),
    );
    expect(hover('shade(c: vec3)')).toBe(hover('shade(m'));
  });

  it('keeps the hover of a parameter as the author wrote it', () => {
    expect(hover('c: vec3')).toBe(`${fence('(parameter) c: vec3')}\n\nthe base colour`);
  });

  it('shows Math as a value and a member as a method of Math', () => {
    expect(hover('Math.sin')).toBe(
      [
        fence('const Math: MathObject'),
        'The ECMAScript `Math` object. Each member takes and returns scalars, and lowers to the WGSL builtin of the same meaning.',
        see(
          'ECMAScript (MDN)',
          'https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math',
        ),
        reference('math'),
      ].join('\n\n'),
    );
    expect(firstLine('sin(d')).toBe('(method) Math.sin(x: f32): f32');
    expect(hover('sin(d')).toContain('*@param* `x` — An angle in radians.');
    expect(hover('sin(d')).toContain(reference('math/sin'));
  });

  it('shows a type, an attribute and a built-in value in the same four sections', () => {
    expect(hover('vec2>')).toBe(
      [
        fence('type vec2'),
        'A two-component vector of `f32`.',
        wgsl('vector-types'),
        reference('types/vec2'),
      ].join('\n\n'),
    );
    expect(hover('fragment export')).toBe(
      [
        fence('@fragment'),
        "Marks the pipeline's fragment-stage entry point, on the function declaration: `@fragment export function fs(…) { … }`. The entry takes the function's name.",
        wgsl('fragment-attr'),
        reference('attributes/fragment'),
      ].join('\n\n'),
    );
    expect(hover('"position"')).toBe(
      [
        fence('(builtin value) "position": vec4'),
        "The vertex's clip-space position (vertex output) or the fragment's window-space position (fragment input).",
        wgsl('position-builtin-value'),
        reference('builtin-values/position'),
      ].join('\n\n'),
    );
  });

  it('shows a language constant and a local', () => {
    expect(hover('TAU')).toBe(
      [
        fence('const TAU: f32'),
        'The mathematical constant 2π (tau), inlined as a compile-time `f32` literal (approximately 6.28318). Defined as 2 times `Math.PI`.',
        reference('constants/TAU'),
      ].join('\n\n'),
    );
    expect(hover('n = normalize')).toBe(fence('const n: vec3'));
  });
});

describe('a hover, signature help and completion never show a @remarks', () => {
  it('leaves the specification text for the declaration file', () => {
    expect(hover('normalize(vec3')).not.toContain('remarks');
    expect(hover('normalize(vec3')).not.toContain('WGSL specification, §');
  });
});
