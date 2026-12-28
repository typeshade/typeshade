// Verifies: Rule 11.10, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { parseAst } from 'vite';
import { loadedShaders, resolveLoaded, TAKES_LOAD_FORM } from './vite-load-form.js';

const IMPORT = `import program from './a.shade.ts';\n`;
const DEVICE = `import { createDevice } from 'typeshade/runtime';\n`;
const FILES: Readonly<Record<string, string>> = {
  './a.shade.ts': '/app/a.shade.ts',
  '#a': '/app/a.shade.ts',
  './b.shade.ts': '/app/b.shade.ts',
  './a.shade.ts?raw': '/app/a.shade.ts?raw',
  'typeshade/runtime': '/p/src/runtime.ts',
  './mine.js': '/app/mine.js',
};

type Taken = boolean | 'external';

const contextOf = (taken: Taken) => ({
  parse: parseAst,
  resolve: async (source: string) => {
    if (source === TAKES_LOAD_FORM)
      return taken === false ? null : { id: source, external: taken === 'external' };
    if (source === './out.shade.ts') return { id: '/app/a.shade.ts', external: true };
    return FILES[source] === undefined ? null : { id: FILES[source] };
  },
});

const loadedIn = async (code: string, taken: Taken = true): Promise<Record<string, string>> =>
  Object.fromEntries(
    await loadedShaders(
      contextOf(taken),
      (path) => (path.startsWith('/p/src/') ? path.slice('/p/src/'.length) : undefined),
      code,
      '/app/main.js',
    ),
  );

const LOADED = { '/app/a.shade.ts': '/app/a.shade.ts?typeshade-load' };
const NAMED = { '/app/a.shade.ts': '/app/a.shade.ts?typeshade-load-names' };

describe('the form that a use of the default import gets (change 0223)', () => {
  it.each([
    ['device.load(program)', 'd.load(program);'],
    ['an optional call', 'd?.load?.(program, { console: true });'],
    ['this.load(program)', 'class A { f() { this.load(program); } }'],
    ['createDevice({ programs })', `${DEVICE}createDevice({ programs: [program], prefer: [] });`],
    [
      'a renamed createDevice',
      `import { createDevice as open } from 'typeshade/runtime';\nopen({ 'programs': [program] });`,
    ],
    [
      'the createDevice of a namespace',
      `import * as rt from 'typeshade/runtime';\nrt.createDevice({ programs: [program] });`,
    ],
    ['the name as a key', 'd.load(program); x.program = { program: 1 };'],
    ['no use', ''],
    ['a re-export of that name from another file', `export { program } from './mine.js';`],
  ])('is the load form for %s', async (_use, code) => {
    expect(await loadedIn(IMPORT + code)).toEqual(LOADED);
  });

  it.each([
    ['this.#load(program)', 'class A { #load(p) {} f() { this.#load(program); } }'],
    ['super.load(program)', 'class A extends B { f() { super.load(program); } }'],
    ['a plain load(program)', 'load(program);'],
    ['a computed load', 'd["load"](program);'],
    ['a load that the page names', 'd[load](program);'],
    ['export * as of the same file', `d.load(program);\nexport * as all from './a.shade.ts';`],
    ['the second argument of load', 'd.load(x, program);'],
    ['load(given ?? program)', 'd.load(given ?? program);'],
    ['a createDevice that the file declares', 'createDevice({ programs: [program] });'],
    [
      'a createDevice that another file exports',
      `import { createDevice } from './mine.js';\ncreateDevice({ programs: [program] });`,
    ],
    [
      'a createDevice that a parameter hides',
      `${DEVICE}const f = ({ createDevice }) => createDevice({ programs: [program] });`,
    ],
    ['a member createDevice', `${DEVICE}x.createDevice({ programs: [program] });`],
    ['the programs of another object', `${DEVICE}sizes({ programs: [program] });`],
    ['a message', `${DEVICE}worker.postMessage({ programs: [program] });`],
    ['a spread in programs', `${DEVICE}createDevice({ programs: [...program] });`],
    ['a field', 'd.load(program); program.wgsl;'],
    ['a table', 'export const all = { program };'],
    ['a re-export', 'export { program };'],
    ['a helper of the file', 'const f = (p) => d.load(p); f(program);'],
    ['a parameter of the same name', 'const f = (program) => d.load(program);'],
    ['the word manifest', 'd.load(program); const keep = ["manifest"];'],
    ['import * as of the same file', `import * as all from './a.shade.ts';\nd.load(program);`],
    ['import() of the same file', `d.load(program); import('#a');`],
    ['import() of a template literal', 'd.load(program); import(`#a`);'],
    [
      'a re-export of the default',
      `d.load(program);\nexport { default as p } from './a.shade.ts';`,
    ],
    ['code that does not parse', 'd.load(program) as any as;'],
  ])('is the whole form for %s', async (_use, code) => {
    expect(await loadedIn(IMPORT + code)).toEqual({});
  });

  it('is the whole form in a build that does not take the load form', async () => {
    expect(await loadedIn(`${IMPORT}d.load(program);`, false)).toEqual({});
    expect(await loadedIn(`${IMPORT}d.load(program);`, 'external')).toEqual({});
  });

  it('leaves a shader file that stays outside the build', async () => {
    const out = `import program from './out.shade.ts';\nd.load(program);`;
    expect(await loadedIn(out)).toEqual({});
    const loaded = new Map(Object.entries(LOADED));
    expect(await resolveLoaded(contextOf(true), loaded, './out.shade.ts', '/app/main.js')).toEqual({
      id: '/app/a.shade.ts',
      external: true,
    });
  });

  it('decides for each program of a file apart', async () => {
    const code = `${IMPORT}import other from './b.shade.ts';\nd.load(program); use(other);`;
    expect(await loadedIn(code)).toEqual(LOADED);
  });

  it.each([
    `import program, { a, b as c } from './a.shade.ts'; d.load(program);`,
    `import { a, default as program, b as c } from "./a.shade.ts"; d.load(program);`,
    `import program from './a.shade.ts';\nimport { a } from '#a';\nd.load(program);`,
    `import program from './a.shade.ts';\nexport { a } from './a.shade.ts';\nd.load(program);`,
  ])('keeps the other names of %j', async (code) => {
    expect(await loadedIn(code)).toEqual(NAMED);
  });

  it('needs each default import of a file to be loaded', async () => {
    const twice = `${IMPORT}import again from '#a';\nd.load(program);`;
    expect(await loadedIn(`${twice} d.load(again);`)).toEqual(LOADED);
    expect(await loadedIn(`${twice} use(again);`)).toEqual({});
  });

  it('leaves an import with attributes, and one of the file with a query', async () => {
    const typed = `import program from './a.shade.ts' with { type: 'x' };\nd.load(program);`;
    expect(await loadedIn(typed)).toEqual({});
    expect(await loadedIn(`import text from './a.shade.ts?raw';\nd.load(text);`)).toEqual({});
  });

  it('gives each import of the file its form, and any other what it resolves to', async () => {
    const loaded = new Map(Object.entries(LOADED));
    const to = (source: string) => resolveLoaded(contextOf(true), loaded, source, '/app/main.js');
    expect(await to('#a')).toEqual({ id: '/app/a.shade.ts?typeshade-load' });
    expect(await to('./a.shade.ts?raw')).toEqual({ id: '/app/a.shade.ts?raw' });
    expect(await to('./b.shade.ts')).toEqual({ id: '/app/b.shade.ts' });
    expect(await to('./gone.js')).toBeNull();
  });
});
