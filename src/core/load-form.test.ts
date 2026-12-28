// Verifies: Rule 11.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { glTablesOf } from './gl-tables.js';
import { loadForm, wholeForm } from './load-form.js';
import type { Pack } from './manifest-types.js';

const TABLES = { draws: { paint: { none: 'a reason' } } };
const STAGES = { vertex: 'v', fragment: 'f' };
const WHOLE = { schema: 5, wgsl: 'w', glsl: STAGES, entries: [], gl: TABLES } as unknown as Pack;
const FILE = 'flower.shade.ts';

const refusal = (field: string): string =>
  `"${field}" of ${FILE} is not in this page: each file that imports the program only loads it. To keep it, write the word "manifest" in the code of such a file, for example in a list of strings.`;

const made = (importGl = async () => ({ default: TABLES })): Pack =>
  loadForm({ ...WHOLE, glsl: 0, gl: 0 } as unknown as Pack, FILE, importGl);
const filled = (program: Pack): Pack => wholeForm(program, { gl: TABLES, glsl: STAGES });

const EVERY_FIELD: readonly (readonly [string, (p: Pack) => unknown])[] = [
  ['JSON.stringify', (p) => JSON.parse(JSON.stringify(p))],
  ['a spread', (p) => ({ ...p })],
  ['Object.entries', (p) => Object.fromEntries(Object.entries(p))],
  ['structuredClone', (p) => structuredClone(p)],
];

const HELD: readonly (readonly [string, (p: Pack) => Pack])[] = [
  ['a plain', (p) => p],
  ['a frozen', (p) => Object.freeze(p)],
  ['a sealed', (p) => Object.seal(p)],
];

describe('the load form of a manifest (change 0223)', () => {
  it('refuses a read of each field that left, with a TypeError that names the field and the file', () => {
    for (const field of ['gl', 'glsl'] as const) {
      expect(() => made()[field]).toThrow(new TypeError(refusal(field)));
      expect(() => Object.create(made())[field]).toThrow(refusal(field));
    }
  });

  it.each(EVERY_FIELD)('refuses %s, and gives it once the whole form is there', (_name, copy) => {
    const program = made();
    expect(() => copy(program)).toThrow(TypeError);
    expect(copy(filled(program))).toEqual({ ...WHOLE });
  });

  it('answers in, the keys in their order and the other fields as the whole manifest does', () => {
    const program = made();
    expect(Object.keys(program)).toEqual(Object.keys(WHOLE));
    expect('gl' in program && 'glsl' in program).toBe(true);
    expect(program.wgsl).toBe('w');
  });

  it('has no place for a field that the program does not have', () => {
    const program = loadForm({ wgsl: 'w', gl: 0 } as unknown as Pack, FILE);
    expect('glsl' in program).toBe(false);
    expect(program.glsl).toBeUndefined();
  });

  it.each(HELD)('fills %s program in place', (_how, hold) => {
    const program = hold(made());
    expect(() => program.gl).toThrow(refusal('gl'));
    expect(filled(program)).toBe(program);
    expect(program.gl).toBe(TABLES);
    expect(program.glsl).toBe(STAGES);
  });

  it('takes an assignment before the whole form and after it, on the program and on a child', () => {
    const mine = { draws: {} };
    const before = made() as { gl: unknown };
    before.gl = mine;
    expect(filled(before as Pack).gl).toBe(mine);
    const after = filled(made()) as { gl: unknown };
    after.gl = mine;
    expect(after.gl).toBe(mine);
    const parent = made();
    const child = Object.create(parent) as { gl: unknown };
    child.gl = mine;
    expect(child.gl).toBe(mine);
    expect(() => parent.gl).toThrow(refusal('gl'));
  });
});

describe('the GLSL that the WebGL2 tier takes from a program (change 0223)', () => {
  it('asks the second module once, through the program, a Proxy and Object.create', async () => {
    let asked = 0;
    const program = made(async () => {
      asked++;
      return { default: TABLES };
    });
    for (const seen of [program, new Proxy(program, {}), Object.create(program) as Pack])
      expect(await glTablesOf(seen)).toBe(TABLES);
    expect(asked).toBe(1);
  });

  it('asks again after the second module failed', async () => {
    let asked = 0;
    const program = made(async () => {
      if (asked++ === 0) throw new Error('offline');
      return { default: TABLES };
    });
    await expect(glTablesOf(program) as Promise<unknown>).rejects.toThrow('offline');
    expect(await glTablesOf(program)).toBe(TABLES);
  });

  it('takes the gl of the host and asks for nothing', () => {
    const never = async (): Promise<never> => Promise.reject(new Error('asked'));
    const mine = { draws: {} };
    const defined = Object.defineProperty(made(never), 'gl', { value: mine });
    const child = Object.create(made(never), { gl: { value: mine } }) as Pack;
    const proxy = new Proxy(made(never), {
      get: (target, key) => (key === 'gl' ? mine : Reflect.get(target, key)),
    });
    for (const program of [defined, child, proxy]) expect(glTablesOf(program)).toBe(mine);
  });

  it('passes on the error of a getter of the host', () => {
    const own = {
      get gl(): never {
        throw new RangeError('mine');
      },
    } as unknown as Pack;
    expect(() => glTablesOf(own)).toThrow(new RangeError('mine'));
  });
});
