import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { reflect } from '../../core/reflect.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { bothTake } from '../../testing/both-halves.js';

const INHERITED = Object.getOwnPropertyNames(Object.prototype);
const FILE = 'a.shade.ts';
const ENGINES = [
  ['tree', compileModule],
  ['js', compileModuleJs],
] as const;
const source = (text: string): string => `"use typeshade";\n${text}\n`;

const HELPER = (name: string): string =>
  source(
    `export function ${name}(x: f32): f32 { return x * 2.; }\n` +
      `export function f(a: f32): f32 { return ${name}(a) + 1.; }`,
  );
const WITH_STATE = (name: string): string =>
  source(
    `let k = 1.;\nexport function ${name}(a: f32): f32 { k += a; return k; }\n` +
      `export function f(a: f32): f32 { return ${name}(a); }`,
  );

describe.each(INHERITED)('%s, a name of Object.prototype that the file declares', (name) => {
  it('is a function that reflect reads and that each CPU engine runs', () => {
    const { module } = bothTake(HELPER(name)).result;
    expect(reflect(module!).bindGroups).toEqual([]);
    for (const [engine, build] of ENGINES) {
      const { fns } = build(module!);
      expect([fns.f!(1.5), fns[module!.funcs[0]!.name]!(1.5)], engine).toEqual([4, 3]);
    }
  });

  it('starts a private variable over for each call of the host', () => {
    const { module } = bothTake(WITH_STATE(name)).result;
    for (const [engine, build] of ENGINES) {
      const { fns } = build(module!);
      const own = fns[module!.funcs[0]!.name]!;
      expect([own(1.5), own(1.5), fns.f!(1.5)], engine).toEqual([2.5, 2.5, 2.5]);
    }
  });

  it('is no function of a module that does not declare it', () => {
    const { result } = bothTake(source('export function f(a: f32): f32 { return a; }'));
    for (const [engine, build] of ENGINES)
      expect(build(result.module!).fns[name], engine).toBeUndefined();
    expect(() => result.eval(name, [1])).toThrow(`No function "${name}" in module`);
  });

  it('is a type whose hover and color are those of the declaration', () => {
    const read = (type: string) => {
      const text = source(
        `/** Doc. */\ninterface ${type} { a: f32 }\nexport function f(s: ${type}): f32 { return s.a; }`,
      );
      const service = createTypeshadeLanguageService();
      service.openDocument(FILE, text);
      const at = text.lastIndexOf(`: ${type}`) + 2;
      return {
        hover: service
          .getHover(FILE, service.positionAt(FILE, at)!)
          ?.contents.replaceAll(type, '_'),
        tokens: service.getSemanticTokens(FILE).map((t) => `${t.type} ${t.modifiers.join()}`),
      };
    };
    expect(read(name)).toEqual(read('Plain'));
    expect(read(name).hover).toContain('Doc.');
  });
});
