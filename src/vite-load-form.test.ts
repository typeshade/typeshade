// Verifies: Rule 11.10, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { parseAst } from 'vite';
import { LOADS, TAKES_LOAD_FORM, withLoadForms } from './vite-load-form.js';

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

const rewritten = (code: string, taken = true): Promise<string | undefined> =>
  withLoadForms(
    {
      parse: parseAst,
      resolve: async (source) => {
        if (source === TAKES_LOAD_FORM) return taken ? { id: source } : null;
        return FILES[source] === undefined ? null : { id: FILES[source] };
      },
    },
    (path) => (path.startsWith('/p/src/') ? path.slice('/p/src/'.length) : undefined),
    code,
    '/app/main.js',
  );

const LOADED = `import program from ${JSON.stringify(`${LOADS}/app/a.shade.ts`)};`;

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
  ])('is the load form for %s', async (_use, code) => {
    const out = await rewritten(IMPORT + code);
    expect(out).toContain(LOADED);
    expect(out).not.toContain(`'./a.shade.ts'`);
  });

  it.each([
    ['this.#load(program)', 'class A { #load(p) {} f() { this.#load(program); } }'],
    ['super.load(program)', 'class A extends B { f() { super.load(program); } }'],
    ['a plain load(program)', 'load(program);'],
    ['a computed load', 'd["load"](program);'],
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
    [
      'a re-export of the default',
      `d.load(program);\nexport { default as p } from './a.shade.ts';`,
    ],
    ['code that does not parse', 'd.load(program) as any as;'],
  ])('is the whole form for %s', async (_use, code) => {
    expect(await rewritten(IMPORT + code)).toBeUndefined();
  });

  it('is the whole form in a build that does not take the load form', async () => {
    expect(await rewritten(`${IMPORT}d.load(program);`, false)).toBeUndefined();
  });

  it('decides for each program of a file apart', async () => {
    const out = await rewritten(
      `${IMPORT}import other from './b.shade.ts';\nd.load(program); use(other);`,
    );
    expect(out).toContain(LOADED);
    expect(out).toContain(`import other from './b.shade.ts';`);
  });

  it.each([
    `import program, { a, b as c } from './a.shade.ts'; d.load(program);`,
    `import { a, default as program, b as c } from "./a.shade.ts"; d.load(program);`,
    `import program, {\n  a,\n  b as c,\n} from './a.shade.ts'; d.load(program);`,
    `import program,{a,b as c}from'./a.shade.ts'\nd.load(program);`,
    `import program, {\n  a, // the first\n  b // the second\n   as c } from './a.shade.ts'; d.load(program);`,
  ])('keeps the other names of %j, and each later position', async (code) => {
    const out = (await rewritten(code))!;
    const body = parseAst(out).body as unknown as {
      specifiers?: { local: { name: string } }[];
      source?: { value: string };
    }[];
    const named = body.find((n) => n.source?.value === './a.shade.ts')!;
    expect(named.specifiers!.map((s) => s.local.name)).toEqual(['a', 'c']);
    expect(out).toContain(LOADED);
    const place = (text: string): readonly number[] => {
      const lines = text.slice(0, text.indexOf('d.load')).split('\n');
      return [lines.length, lines.at(-1)!.length];
    };
    expect(place(out)).toEqual(place(code));
  });

  it('leaves an import of the file with a query', async () => {
    expect(await rewritten(`import text from './a.shade.ts?raw';\nd.load(text);`)).toBeUndefined();
  });
});
