// Verifies: Rule 8.17, Rule 8.18
import { describe, expect, it } from 'bun:test';
import { emitModuleAt } from '../../../core/backends/wgsl.js';
import { bothRefuse } from '../../../testing/both-halves.js';
import { agreesWithJavaScript, textureEntry } from '../../../testing/texture-programs.js';

const CLASSES = `
class V { constructor(readonly t: RW, public k: f32) {} go(x: f32): f32 { return textureLoad(this.t, vec2u(0, 0)).x + x * this.k; } }
class Two { constructor(readonly t: RW, readonly u: RW, public k: f32) {} go(x: f32): f32 { return textureLoad(this.t, vec2u(0, 0)).x * textureLoad(this.u, vec2u(1, 0)).x + x * this.k; } }
class F { constructor(readonly f: (x: f32) => f32) {} }
function ap(f: (x: f32) => f32): f32 { return f(2.); }`;

const CHOSEN = 'let q = h; if (out[1] < 5.) { q = g; }';

const agrees = (body: string, before = ''): void => {
  agreesWithJavaScript(textureEntry(body, CLASSES + before));
};

describe('a function value captures an object that holds a texture', () => {
  it.each([
    ['handed to a function', 'const l = new V(tex, 3.); out[0] = ap((x) => l.go(x));'],
    ['handed as a method in an arrow', 'out[0] = ap((x) => new V(tex, 3.).go(x));'],
    [
      'in a field',
      'const l = new V(tex, 3.); const o = new F((x: f32): f32 => l.go(x)); out[0] = o.f(1.);',
    ],
    [
      'chosen at run time',
      `const l = new V(tex, 3.); const g = (x: f32): f32 => l.go(x); const h = (x: f32): f32 => x; ${CHOSEN} out[0] = q(1.);`,
    ],
    [
      'with two textures',
      'const l = new Two(tex, tex2, 1.); const o = new F((x: f32): f32 => l.go(x)); out[0] = o.f(1.);',
    ],
  ])('%s', (_, body) => {
    agrees(body);
  });
});

it('a function gives the function value back', () => {
  agrees(
    'out[0] = held(new V(tex, 3.)).f(1.);',
    '\nfunction held(l: V): F { return new F((x: f32): f32 => l.go(x)); }',
  );
});

describe('the object is written after the function value captures it', () => {
  it.each([
    [
      'by its owner',
      'const l = new V(tex, 3.); const o = new F((x: f32): f32 => l.go(x)); l.k = 4.; out[0] = o.f(1.);',
    ],
    [
      'by the function value',
      'const l = new V(tex, 3.); const o = new F((x: f32): f32 => { l.k = l.k + x; return l.go(x); }); out[0] = o.f(1.) + o.f(2.); out[1] = l.k;',
    ],
    [
      'and the function value is chosen at run time',
      `const l = new V(tex, 3.); const g = (x: f32): f32 => l.go(x); const h = (x: f32): f32 => x; ${CHOSEN} l.k = 4.; out[0] = q(1.);`,
    ],
    [
      'and it holds two textures',
      'const l = new Two(tex, tex2, 1.); const o = new F((x: f32): f32 => l.go(x)); l.k = 3.; out[0] = o.f(1.); out[1] = l.go(2.);',
    ],
    [
      'and a new object is made in each turn of a loop',
      'let s = 0.; for (let i = 0; i < 3; i++) { const l = new V(tex, f32(i)); const o = new F((x: f32): f32 => l.go(x)); l.k += 1.; s += o.f(1.); } out[0] = s;',
    ],
    [
      'and the texture changes too',
      'const l = new V(tex, 3.); const o = new F((x: f32): f32 => { textureStore(l.t, vec2u(0, 0), vec4(x)); return l.go(x); }); l.k = 2.; out[0] = o.f(5.);',
    ],
    [
      'and only a call of its method reads it',
      'const l = new Two(tex, tex2, 1.); const o = new F((x: f32): f32 => l.k * x); l.k = 3.; out[0] = o.f(1.); const z = l.go(2.); out[1] = z;',
    ],
  ])('%s', (_, body) => {
    agrees(body);
  });

  it('in a function that takes the texture', () => {
    agrees(
      'out[0] = run(tex, 2.) + run(tex, 1.);',
      '\nfunction run(t: RW, y: f32): f32 { const l = new V(t, y); const o = new F((x: f32): f32 => l.go(x)); l.k = 9.; return o.f(y); }',
    );
  });

  it('beside a function that nothing calls', () => {
    agrees(
      'const l = new V(tex, 3.); const o = new F((x: f32): f32 => l.go(x)); l.k = 4.; out[0] = o.f(1.);',
      '\nfunction un(t: RW): f32 { const l = new V(t, 1.); const o = new F((x: f32): f32 => l.go(x)); l.k = 2.; return o.f(1.); }',
    );
  });
});

describe('a list that holds the object is written, beside another function value of its type', () => {
  const LIST = 'const l = [new V(tex, 1.)]; const o = new F((x: f32): f32 => l[0].go(x));';
  it.each([
    [
      'that captures nothing',
      `${LIST} const p = new F((x: f32): f32 => x * 100.); l[0].k = 4.; out[0] = o.f(2.); out[1] = p.f(2.);`,
    ],
    [
      'that is chosen at run time',
      'const l = [new V(tex, 1.)]; const g = (x: f32): f32 => l[0].go(x); const h = (x: f32): f32 => x; ' +
        `${CHOSEN} l[0].k = 4.; out[0] = q(1.);`,
    ],
    [
      'and the list is replaced',
      `let l = [new V(tex, 1.)]; const o = new F((x: f32): f32 => l[0].go(x)); const p = new F((x: f32): f32 => x * 100.); l = [new V(tex, 3.)]; out[0] = o.f(3.); out[1] = p.f(1.);`,
    ],
    [
      'that gives nothing',
      `const l = [new V(tex, 1.)]; const o = new G((x: f32): void => { out[0] = l[0].go(x); }); const p = new G((x: f32): void => { out[1] = x; }); l[0].k = 4.; o.f(2.); p.f(3.);`,
    ],
  ])('%s', (_, body) => {
    agrees(body, '\nclass G { constructor(readonly f: (x: f32) => void) {} }');
  });
});

describe('a function that no entry reaches writes an object that a function value captures', () => {
  const WRITTEN =
    'const l = new V(tex2, 1.); const o = new F((x: f32): f32 => l.go(x)); l.k = 2.; out[1] = ap(o.f);';
  const GIVEN =
    'const l = new V(t, 1.); const o = new F((x: f32): f32 => l.go(x)); l.k = 2.; return o.f(1.);';
  const REPLACED =
    'let l = new V(tex2, 1.); const o = new F((x: f32): f32 => l.go(x)); l = new V(tex2, 5.); out[1] = o.f(1.);';

  it.each([
    [
      'and the entry captures no object',
      'let k = 1.; const o = new F((x: f32): f32 => k * x); k = 4.; out[0] = ap(o.f);',
      WRITTEN,
      '',
    ],
    [
      'and the entry captures an object with another texture',
      'const l = new V(tex, 3.); const o = new F((x: f32): f32 => l.go(x)); l.k = 4.; out[0] = o.f(1.);',
      'const l = new Two(tex2, tex, 1.); const o = new F((x: f32): f32 => l.go(x)); l.k = 2.; out[1] = o.f(1.);',
      '',
    ],
    [
      'and the entry replaces an object of the same class',
      'let l = new V(tex2, 1.); const o = new F((x: f32): f32 => l.go(x)); l = new V(tex2, 3.); out[0] = o.f(1.);',
      REPLACED,
      '',
    ],
    ['and the entry uses no function value', 'out[0] = 1.;', WRITTEN, ''],
    [
      'and it gives the texture to a helper',
      'const l = new V(tex, 3.); const o = new F((x: f32): f32 => l.go(x)); l.k = 4.; out[0] = o.f(1.);',
      'out[1] = help(tex2);',
      `\nfunction help(t: RW): f32 { ${GIVEN} }`,
    ],
  ])('%s', (_, main, host, before) => {
    const module = agreesWithJavaScript(
      textureEntry(main, `${CLASSES}${before}\nexport function host(): void { ${host} }`),
      { hosts: ['host'] },
    );
    for (const level of ['O0', 'O1', 'O2'] as const)
      expect(emitModuleAt(module, level)).not.toMatch(/\bV\b|\bTwo\b/);
  });
});

it('a function value captures one and an object that both hold one texture', () => {
  agrees(
    'const l = new V(tex, 3.); const g = (x: f32): f32 => l.go(x); const o = new F((x: f32): f32 => g(x) + l.k); l.k = 4.; out[0] = o.f(1.);',
  );
});

it('two written objects of one class with different textures say why they are refused', () => {
  bothRefuse(
    textureEntry(
      'const l = new V(tex, 3.); const m = new V(tex2, 4.); const o = new F((x: f32): f32 => l.go(x)); const p = new F((x: f32): f32 => m.go(x)); l.k = 5.; out[0] = o.f(1.) + p.f(1.);',
      CLASSES,
    ),
    'TS8099',
    [
      'An object or a list here holds a texture: a texture is a resource handle, which is not a ' +
        'value, and no object or list can hold one. Pass each texture as a parameter of its own.',
    ],
  );
});
