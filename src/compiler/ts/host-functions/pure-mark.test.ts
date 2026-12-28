// Verifies: Rule 6.7, Rule 6.12

import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const USE = `
@fragment
export function fs(q: location<0, vec2>): vec4 {
  return vec4(h(q.x) + h(q.x));
}
`;

const NEEDS_HOST = 'Backend emit failed: the module needs host symbols';

const source = (decls: string, use = ''): string => `"use typeshade";\n${decls}\n${use}`;

const take = (text: string, extra: Parameters<typeof bothTake>[1] = {}) =>
  bothTake(text, { allowedWarnings: [NEEDS_HOST], ...extra });

describe('@pure on a declare function (change 0218, P3)', () => {
  it.each([
    '@pure declare function h(x: f32): f32;',
    '@pure\ndeclare function h(x: f32): f32;',
    '@pure export declare function h(x: f32): f32;',
    'export @pure declare function h(x: f32): f32;',
  ])('takes %s', (decl) => {
    const { result } = take(source(decl, USE));
    for (const text of [result.wgsl!, result.glsl!.fragment]) {
      expect(text.match(/h\(q\.x\)/g)).toHaveLength(1);
    }
    expect(result.module.externs?.map((x) => 'pure' in x)).toEqual([true]);
  });

  it('leaves a declare function with no mark as it was', () => {
    const { result } = take(source('declare function h(x: f32): f32;', USE));
    for (const text of [result.wgsl!, result.glsl!.fragment]) {
      expect(text.match(/h\(q\.x\)/g)).toHaveLength(2);
    }
    expect(result.module.externs?.map((x) => 'pure' in x)).toEqual([false]);
  });

  it('says in hover that the function is marked', () => {
    const marked = take(source('@pure declare function h(x: f32): f32;', USE));
    expect(marked.hover('h(q.x)')).toContain('supplied by the host\n\nmarked "@pure"');
    const plain = take(source('declare function h(x: f32): f32;', USE));
    expect(plain.hover('h(q.x)')).not.toContain('marked');
  });

  it('documents the mark in hover with the conditions of the promise', () => {
    const hover = take(source('@pure declare function h(x: f32): f32;')).hover('pure');
    for (const condition of ['writes nothing', 'discard', 'derivative', 'equal arguments']) {
      expect(hover).toContain(condition);
    }
  });

  it('offers @pure before a declare function and nowhere else', () => {
    const labels = (text: string): readonly string[] => {
      const service = createTypeshadeLanguageService();
      service.openDocument('a.shade.ts', text);
      const at = text.indexOf('@pu') + 3;
      return service
        .getCompletions('a.shade.ts', service.positionAt('a.shade.ts', at))
        .map((i) => i.label);
    };
    expect(labels(source('@pu\ndeclare function h(x: f32): f32;'))).toContain('@pure');
    expect(labels(source('@pu\nexport function f(): f32 {\n  return 1.;\n}'))).not.toContain(
      '@pure',
    );
  });

  it('leaves the name pure to the author', () => {
    take(source('const pure = 1.;\nexport function z(): f32 {\n  return pure;\n}'));
  });

  const argument = '"@pure" takes no argument: write "@pure declare function h(…)".';
  const notHere = (what: string): string =>
    `"@pure" does not apply to ${what}: it marks a \`declare function\`. Remove it.`;
  const staged =
    'An entry needs a body, and "h" is supplied by the host, so it takes no stage attribute.';

  const REFUSED: readonly (readonly [string, string, string])[] = [
    ['@pure() declare function h(x: f32): f32;', 'TS8028', argument],
    ['@pure(1) declare function h(x: f32): f32;', 'TS8028', argument],
    [
      '@pure @pure declare function h(x: f32): f32;',
      'TS8028',
      '"@pure" is written twice on "h": keep one.',
    ],
    ['@pure @vertex declare function h(x: f32): f32;', 'TS8020', staged],
    ['@compute([1]) @pure declare function h(x: f32): f32;', 'TS8020', staged],
    [
      '@pure declare function h(x: f32): void;',
      'TS8028',
      '"@pure" says that "h" writes nothing, and a "void" function then does nothing: remove ' +
        '"@pure", or give "h" a result type.',
    ],
    [
      '@prue declare function h(x: f32): f32;',
      'TS8028',
      'Unknown attribute "@prue". Did you mean "@pure"?',
    ],
    ['@pure function h(x: f32): f32 {\n  return x;\n}', 'TS8028', notHere('a function')],
    [
      '@pure @fragment export function e(): vec4 {\n  return vec4(1.);\n}',
      'TS8028',
      notHere('a function'),
    ],
    ['@pure declare const b: uniform<f32>;', 'TS8028', notHere('a declaration')],
    ['@pure declare const b: extern<f32>;', 'TS8028', notHere('a declaration')],
    ['@pure interface A {\n  x: f32;\n}', 'TS8028', notHere('a declaration')],
    ['@pure type A = f32;', 'TS8028', notHere('a declaration')],
    ['@pure class A {\n  x: f32 = 0.;\n}', 'TS8028', notHere('a class')],
    ['class A {\n  @pure x: f32 = 0.;\n}', 'TS8028', notHere('a struct field')],
  ];
  it.each(REFUSED)('refuses %s', (decl, code, sentence) => {
    bothRefuse(source(decl), code, sentence);
  });

  it.each([
    ['a method', '@pure m(): f32 {\n    return 1.;\n  }'],
    ['a static method', '@pure static m(): f32 {\n    return 1.;\n  }'],
    ['a getter', '@pure get m(): f32 {\n    return 1.;\n  }'],
  ])('refuses the mark on %s', (_what, member) => {
    bothRefuse(
      source(`class A {\n  x: f32 = 0.;\n  ${member}\n}`),
      'TS8028',
      notHere('a class member'),
    );
  });

  it('says where a host function is declared when the mark is inside a function', () => {
    bothRefuse(
      source(
        'export function f(): f32 {\n  @pure declare function h(x: f32): f32;\n  return h(1.);\n}',
      ),
      'TS8028',
      '"@pure" marks a host function, and a host function is declared at the top level of the ' +
        'file: move the declaration there.',
    );
  });

  it.each([
    ['@prue function h(x: f32): f32 {\n  return x;\n}', 'Unknown attribute "@prue". '],
    ['@prue class A {\n  x: f32 = 0.;\n}', 'Unknown attribute "@prue". '],
  ])('does not suggest "@pure" where it is refused: %s', (decl, start) => {
    const found = bothHalves(source(decl)).compiler;
    expect(found).toHaveLength(1);
    expect(found[0]).toStartWith(`typeshade TS8028: ${start}Supported attributes: `);
  });

  it('refuses the mark written on one of two declarations in one file', () => {
    bothRefuse(
      source('@pure declare function h(x: f32): f32;\ndeclare function h(x: f32): f32;'),
      'TS8023',
      '"h" is declared once with "@pure" and once without, and the host has one function "h": ' +
        'put "@pure" on both declarations or on neither.',
    );
  });

  describe('two files that declare one host function', () => {
    const FILES: Readonly<Record<string, string>> = {
      'marked.shade.ts': '"use typeshade";\nexport @pure declare function h(x: f32): f32;\n',
      'also.shade.ts': '"use typeshade";\n@pure export declare function h(x: f32): f32;\n',
      'plain.shade.ts':
        '"use typeshade";\nexport declare function h(x: f32): f32;\n' +
        'export function flat(x: f32): f32 {\n  return h(x);\n}\n',
      'calls.shade.ts':
        '"use typeshade";\n@pure export declare function h(x: f32): f32;\n' +
        'export function twice(x: f32): f32 {\n  return h(x) + h(x);\n}\n',
    };
    const options = {
      fileName: '/app/a.shade.ts',
      compile: { readDocument: (file: string) => FILES[file.replace(/^.*\//, '')] },
    };
    const entry = (imports: string, value: string): string =>
      source(
        imports,
        `@fragment\nexport function fs(q: location<0, vec2>): vec4 {\n  return vec4(${value});\n}\n`,
      );

    it('takes the mark written in both', () => {
      const { result } = take(
        entry(
          "import { h } from './marked.shade.ts';\nimport { twice } from './calls.shade.ts';",
          'h(q.x) + twice(q.x)',
        ),
        options,
      );
      expect(result.wgsl!.match(/h\(q\.x\)/g)).toHaveLength(1);
    });

    it('refuses the mark written in one', () => {
      bothRefuse(
        entry(
          "import { h } from './marked.shade.ts';\nimport { flat } from './plain.shade.ts';",
          'h(q.x) + flat(q.y)',
        ),
        'TS8023',
        '"/app/marked.shade.ts" and "/app/plain.shade.ts" declare "h" once with "@pure" and once ' +
          'without, and the host has one function "h": put "@pure" on both declarations or on ' +
          'neither.',
        options,
      );
    });
  });
});
