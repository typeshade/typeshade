// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { aliasTypes } from '../../../emit-prod.js';
import { emitModule } from '../../../core/backends/wgsl.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const D = '"use typeshade";\n';
const H = 'declare function h(x: f32): f32;\n';

const fs = (value: string): string =>
  `@fragment export function fs(q: location<0, f32>): location<0, vec4> { return vec4(${value}); }\n`;

const ALSO = (name: string): string =>
  `"${name}" is supplied by the host, and this file also declares "${name}": rename the other declaration.`;

const OF_X = 'Parameter "x" of host function "h" is';
const OF_RESULT = 'The result of host function "h" is';
const FUNCTION = "a function, which the host's text cannot take: use values.";

const VALUE = (name: string): string =>
  `"${name}" is supplied by the host, and using it as a value is not supported yet: call it in a function of this module and use that function.`;

const NAMESPACED =
  '"h" is declared with "declare" inside a namespace, which is not supported yet: a member is emitted as "N_h", and the host defines "h". Declare it at the top of the file.';

describe('the sentences of the refused forms, in both halves', () => {
  const rows: readonly (readonly [string, string, string, string | readonly string[]])[] = [
    [
      'a repeated parameter name',
      'declare function h(x: f32, x: f32): f32;',
      'TS8023',
      'Duplicate parameter "x" in this scope.',
    ],
    [
      'an alias of a function type',
      'type F = (x: f32) => f32;\ndeclare function h(x: F): f32;',
      'TS8002',
      `${OF_X} ${FUNCTION}`,
    ],
    [
      'an alias of a function type as a result',
      'type F = (x: f32) => f32;\ndeclare function h(): F;',
      'TS8002',
      `${OF_RESULT} ${FUNCTION}`,
    ],
    [
      'a union',
      'declare function h(x: f32 | i32): f32;',
      'TS8099',
      `${OF_X} a union, which is not supported yet: pass one type.`,
    ],
    [
      'a union of a function and a value',
      'declare function h(x: ((v: f32) => f32) | f32): f32;',
      'TS8099',
      `${OF_X} a union, which is not supported yet: pass one type.`,
    ],
    [
      'a union result',
      'declare function h(): f32 | i32;',
      'TS8099',
      `${OF_RESULT} a union, which is not supported yet.`,
    ],
    ['an enum of the same name', `enum h { A }\n${H}`, 'TS8023', ALSO('h')],
    [
      'an entry of the same name',
      `declare function fs(x: f32): f32;\n${fs('q')}`,
      'TS8023',
      ALSO('fs'),
    ],
    [
      'an exported function of the same name',
      `${H}export function h(x: f32): f32 { return x; }`,
      'TS8023',
      'Duplicate function "h".',
    ],
    ['a second declaration with export', `${H}export ${H}`, 'TS8023', 'Duplicate function "h".'],
    [
      'an optional parameter before a required one',
      'declare function h(x?: f32, y: f32): f32;',
      'TS8020',
      'Host function "h" has an optional parameter "x", which is not supported yet: declare "x: T" and pass it at each call.',
    ],
    [
      'a rest parameter',
      'declare function h(...x: f32[]): f32;',
      'TS8020',
      'Host function "h" has a rest parameter "x", which is not supported yet: declare one parameter for each value.',
    ],
    [
      'a call of a namespaced declaration',
      `namespace N { ${H} }\n${fs('N.h(q)')}`,
      'TS8099',
      NAMESPACED,
    ],
    ['a module const of the function', `${H}const f = h;\n`, 'TS8099', VALUE('h')],
    ['a module let of the function', `${H}let f = h;\n`, 'TS8099', VALUE('h')],
    [
      'a function with no body in a namespace',
      'namespace N { function f(x: f32): f32; }',
      'TS8020',
      'Function "f" needs a body. If the host\'s shader text supplies it, write "declare function f(…)" at the top of the file.',
    ],
    [
      'an entry with no body',
      '@fragment export function fs(): location<0, vec4>;',
      'TS8020',
      'Function "fs" needs a body.',
    ],
    [
      'a module const that calls it',
      `${H}const K = h(1.);`,
      'TS8003',
      'Module const "K" must be constant, and "h(1.)" calls a function the host supplies. No host function runs at compile time, so call it inside a function.',
    ],
    [
      'an override default that calls it',
      `${H}const p: override<f32> = h(1.);`,
      'TS8014',
      'override "p" default must be a literal; it calls a function the host supplies, so call it inside a function.',
    ],
  ];
  for (const [name, decls, code, sentence] of rows) {
    it(name, () => {
      bothRefuse(`${D}${decls}`, code as 'TS8023', sentence);
    });
  }
});

describe('a host name and another file', () => {
  const files: Readonly<Record<string, string>> = {
    'lib.shade.ts': `${D}export function hp(x: f32): f32 { return x; }\n`,
    'host.shade.ts': `${D}export declare function h(x: f32): f32;\nexport function u(x: f32): f32 { return h(x); }\n`,
  };
  const options = {
    fileName: '/app/a.shade.ts',
    compile: { readDocument: (f: string) => files[f.replace(/^.*\//, '')] },
  };

  it('refuses an import beside a host declaration of the name', () => {
    bothRefuse(
      `${D}import { hp } from './lib.shade.ts';\ndeclare function hp(x: f32): f32;\n${fs('hp(q)')}`,
      'TS8023',
      ALSO('hp'),
      options,
    );
  });

  const supplied = (what: string): string =>
    `"h" is supplied by the host in "/app/host.shade.ts", and "/app/a.shade.ts" declares the ${what} "h": rename the ${what}.`;
  const rows: readonly (readonly [string, string, string])[] = [
    [
      'an entry point',
      'entry point',
      `@fragment export function h(q: location<0, f32>): location<0, vec4> { return vec4(u(q)); }`,
    ],
    ['a binding', 'binding', `declare const h: uniform<f32>;\n${fs('u(q) + h')}`],
    ['an override', 'override', `declare const h: override<f32>;\n${fs('u(q) + h')}`],
  ];
  for (const [name, what, decls] of rows) {
    it(`says that the host supplies the name beside ${name} of it`, () => {
      bothRefuse(
        `${D}import { u } from './host.shade.ts';\n${decls}`,
        'TS8023',
        supplied(what),
        options,
      );
    });
  }
});

describe('a kernel loop with a host call', () => {
  it('says which call keeps it from being a kernel', () => {
    const source = `${D}declare function hp(x: f32): bool;
export function k(o: array<f32>): void {
  for (let i = 0; i < o.length; i++) { if (hp(1.)) { o[i] = 1.; } }
}
`;
    const { result, editor } = bothHalves(source);
    const text = `This loop is not a kernel: line 4 calls hp(), which the host's shader text supplies. Call it outside the function.`;
    expect(result.diagnostics.filter((d) => d.code === 'TS8070').map((d) => d.message)).toEqual([
      text,
    ]);
    expect(editor).toEqual([`typeshade TS8070: ${text}`]);
  });
});

describe('the alias names of obfuscate()', () => {
  it('leaves the name of a declared host function alone, called or not', () => {
    const { result } = bothTake(`${D}declare function a(x: f32): f32;
@fragment export function fs(q: location<0, vec2>): location<0, vec4> {
  const u = vec2(q.y, q.x);
  return vec4(vec2(u.x, u.y) + vec2(q.x, 1.), vec2(q.y, 2.));
}
`);
    const text = emitModule(result.module, { plugins: [aliasTypes()] });
    expect(text).toContain('=vec2<f32>;');
    expect(text).not.toMatch(/alias a=/);
  });
});
