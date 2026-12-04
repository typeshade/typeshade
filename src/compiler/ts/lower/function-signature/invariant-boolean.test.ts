// Verifies: Rule 6.6
import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const USE = '"use typeshade"\n';

const vertexResult = (option: string): string =>
  `${USE}@vertex export function vs(): builtin<"position"${option}> { return vec4(0, 0, 0, 1); }`;

const structPosition = (option: string): string =>
  `${USE}class O { a: builtin<"position"${option}> = vec4(0); }\n` +
  '@vertex export function vs(): O { const o = new O(); o.a = vec4(0, 0, 0, 1); return o; }';

const fragmentParameter = (option: string): string =>
  `${USE}@fragment export function fs(p: builtin<"position"${option}>): location<0, vec4> { return vec4(p.x, 0, 0, 1); }`;

const locationResult = (option: string): string =>
  `${USE}@fragment export function fs(): location<0, vec4${option}> { return vec4(1); }`;

const locationParameter = (option: string): string =>
  `${USE}@fragment export function fs(a: location<0, vec4${option}>): location<0, vec4> { return a; }`;

const structLocation = (option: string): string =>
  `${USE}class O { a: location<0, vec4${option}> = vec4(0); }\n` +
  '@fragment export function fs(): O { const o = new O(); o.a = vec4(1); return o; }';

const POSITIONS = [
  ['a vertex position result', vertexResult],
  ['a struct field position', structPosition],
  ['a fragment position parameter', fragmentParameter],
] as const;

const LOCATIONS = [
  ['a location result', locationResult],
  ['a location parameter', locationParameter],
  ['a struct field location', structLocation],
] as const;

const PLACES = [...POSITIONS, ...LOCATIONS];

const ALIASES =
  'type Yes = true;\ntype No = false;\ntype Chain = Yes;\ntype Wrapped = (true);\n' +
  'type B = boolean;\ntype Both = B;\ntype Cond = true extends true ? true : false;\n' +
  'const K = true;\ntype Query = typeof K;\n';

const READ_ALIASES = ALIASES.slice(0, ALIASES.indexOf('const K'));

const withAliases = (source: string, aliases = ALIASES): string =>
  source.replace(USE, `${USE}${aliases}`);

const value = (written: string, optional = false): string =>
  `, { invariant${optional ? '?' : ''}: ${written} }`;

const INVARIANT_PLACE =
  'The invariant option belongs on builtin<"position">: it is WGSL\'s promise that this ' +
  'position is computed the same way in two pipelines, and no other output has that meaning.';

const booleanText = (written: string): string =>
  `invariant is written "${written}"${written === 'boolean' ? '' : ', which is boolean'}: it ` +
  'takes the literal true or false, as { invariant: true }. A type that is both does not say ' +
  'which one the program means. Write { invariant: true } for the promise, or write no option.';

const unsupportedText = (written: string): string =>
  `invariant is written "${written}", which is not supported yet. Write the literal true or ` +
  'false, or an alias of one: { invariant: true }, or write no option.';

const unreadableText = (written: string): string =>
  `invariant is written "${written}", which the compiler does not read as true or false. It ` +
  'reads the literal true or false, or an alias of one: write { invariant: true }, or write ' +
  'no option.';

describe('the value of invariant is read through aliases (Rule 6.6)', () => {
  it.each(POSITIONS)('%s: an alias to true emits the promise, as true does', (_name, place) => {
    const promise = bothTake(place(value('true'))).result;
    for (const written of ['Yes', 'Chain', 'Wrapped']) {
      const read = bothTake(withAliases(place(value(written)), READ_ALIASES)).result;
      expect(read.wgsl).toContain('@invariant @builtin(position)');
      expect(read.wgsl).toBe(promise.wgsl);
      expect(read.glsl).toEqual(promise.glsl);
    }
  });

  it.each(PLACES)('%s: an alias to false is no option, as false is', (_name, place) => {
    const bare = bothTake(place('')).result;
    const read = bothTake(withAliases(place(value('No')), READ_ALIASES)).result;
    expect(read.wgsl).toBe(bare.wgsl);
    expect(read.glsl).toEqual(bare.glsl);
  });

  it.each(LOCATIONS)('%s: an alias to true is refused as true is (TS8010)', (_name, place) => {
    for (const written of ['Yes', 'Chain', 'Wrapped']) {
      bothRefuse(withAliases(place(value(written)), READ_ALIASES), 'TS8010', INVARIANT_PLACE);
    }
  });

  it.each(PLACES)('%s: true, false and an optional true are read as they were', (_name, place) => {
    bothTake(place(value('false')));
    bothTake(place(value('false', true)));
    if (POSITIONS.some(([, position]) => position === place)) {
      expect(bothTake(place(value('true', true))).result.wgsl).toContain('@invariant');
    }
  });
});

describe('an alias that another shader file declares is read too (Rule 6.6)', () => {
  const LIBRARY =
    'export type Yes = true;\nexport type B = boolean;\nexport type Hidden = true;\n' +
    'export type ThroughHidden = Hidden;\n';
  const readDocument = (uri: string): string | undefined =>
    uri.endsWith('lib.shade.ts') ? `${USE}${LIBRARY}` : undefined;
  const options = { compile: { readDocument } };

  it('an imported alias to true, beside a local alias of the same name, is the promise', () => {
    const source = vertexResult(value('LY')).replace(
      USE,
      `${USE}import type { Yes as LY, ThroughHidden } from "./lib.shade.ts";\ntype Yes = false;\n`,
    );
    expect(bothTake(source, options).result.wgsl).toContain('@invariant @builtin(position)');
    const chained = vertexResult(value('ThroughHidden')).replace(
      USE,
      `${USE}import type { ThroughHidden } from "./lib.shade.ts";\n`,
    );
    expect(bothTake(chained, options).result.wgsl).toContain('@invariant @builtin(position)');
  });

  it('an imported alias to boolean is refused, and the text names the author alias', () => {
    const source = vertexResult(value('LB')).replace(
      USE,
      `${USE}import type { B as LB } from "./lib.shade.ts";\n`,
    );
    bothRefuse(source, 'TS8028', booleanText('LB'), options);
  });
});

describe('a value that resolves to boolean is refused with one TS8028 (Rule 6.6)', () => {
  it.each(PLACES)('%s: boolean, an optional boolean, an alias and true | false', (_name, place) => {
    bothRefuse(place(value('boolean')), 'TS8028', booleanText('boolean'));
    bothRefuse(place(value('boolean', true)), 'TS8028', booleanText('boolean'));
    bothRefuse(withAliases(place(value('B')), READ_ALIASES), 'TS8028', booleanText('B'));
    bothRefuse(withAliases(place(value('Both')), READ_ALIASES), 'TS8028', booleanText('Both'));
    bothRefuse(place(value('true | false')), 'TS8028', booleanText('true | false'));
  });

  it('writes no WGSL for the refused program', () => {
    const halves = bothRefuse(vertexResult(value('boolean')), 'TS8028', booleanText('boolean'));
    expect(halves.result.wgsl ?? '').not.toContain('@invariant');
  });
});

describe('a form that the compiler does not read yet is refused as not supported yet', () => {
  it.each(PLACES)('%s: a conditional type and a typeof query', (_name, place) => {
    bothRefuse(withAliases(place(value('Cond')), READ_ALIASES), 'TS8028', unsupportedText('Cond'));
    bothRefuse(withAliases(place(value('Query'))), 'TS8028', unsupportedText('Query'));
    bothRefuse(withAliases(place(value('typeof K'))), 'TS8028', unsupportedText('typeof K'));
  });
});

describe('a wrong type or a cycle is not read as true or false', () => {
  it.each(PLACES)(
    '%s: string gives the sentence of the compiler in both halves',
    (_name, place) => {
      const halves = bothHalves(place(value('string')));
      const line = `typeshade TS8028: ${unreadableText('string')}`;
      expect(halves.compiler).toEqual([line]);
      expect(halves.editor).toContain(line);
    },
  );

  it.each(PLACES)(
    '%s: a cycle gives one TS8028 and the two TypeScript 2456 lines',
    (_name, place) => {
      const source = place(value('A')).replace(USE, `${USE}type A = B;\ntype B = A;\n`);
      const halves = bothHalves(source);
      const line = `typeshade TS8028: ${unreadableText('A')}`;
      expect(halves.compiler).toEqual([line]);
      expect(halves.editor).toEqual([
        "typescript 2456: Type alias 'A' circularly references itself.",
        "typescript 2456: Type alias 'B' circularly references itself.",
        line,
      ]);
    },
  );
});

describe('a result with two mistakes reports the value first (Rule 12.4)', () => {
  it('a fragment location result written boolean gives T1, not TS8010', () => {
    bothRefuse(locationResult(value('boolean')), 'TS8028', booleanText('boolean'));
  });

  it('a vertex location result written boolean gives T1, not TS8020', () => {
    const source = `${USE}@vertex export function vs(): location<0, vec4${value('boolean')}> { return vec4(0, 0, 0, 1); }`;
    bothRefuse(source, 'TS8028', booleanText('boolean'));
  });
});

describe('a quoted member name is the same member (Rule 6.6)', () => {
  const quoted = (written: string): string => `, { "invariant": ${written} }`;

  it.each(POSITIONS)(
    '%s: "invariant": true emits the promise, as invariant: true does',
    (_name, place) => {
      const promise = bothTake(place(value('true'))).result;
      const read = bothTake(place(quoted('true'))).result;
      expect(read.wgsl).toBe(promise.wgsl);
      expect(read.glsl).toEqual(promise.glsl);
    },
  );

  it.each(LOCATIONS)('%s: "invariant": true is refused as true is (TS8010)', (_name, place) => {
    bothRefuse(place(quoted('true')), 'TS8010', INVARIANT_PLACE);
  });

  it.each(PLACES)('%s: "invariant": boolean is refused with T1', (_name, place) => {
    bothRefuse(place(quoted('boolean')), 'TS8028', booleanText('boolean'));
  });

  it.each(PLACES)('%s: "invariant": string gives T2 in both halves', (_name, place) => {
    const halves = bothHalves(place(quoted('string')));
    const line = `typeshade TS8028: ${unreadableText('string')}`;
    expect(halves.compiler).toEqual([line]);
    expect(halves.editor).toContain(line);
  });
});

describe('a qualified name is no new refusal (A2.3: not a gap)', () => {
  it('an enum member gives what the compiler gave before: nothing', () => {
    const source = withAliases(vertexResult(value('E.On')), 'enum E { On = 1 }\n');
    const halves = bothHalves(source);
    expect(halves.compiler).toEqual([]);
    expect(halves.editor.every((line) => line.startsWith('typescript '))).toBe(true);
  });

  it('a namespace member gives the TS8014 of the namespace and no TS8028', () => {
    const source = withAliases(
      vertexResult(value('N.Yes')),
      'namespace N { export type Yes = true; }\n',
    );
    const halves = bothHalves(source);
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toMatch(/^typeshade TS8014: /);
    expect(halves.editor).toEqual(halves.compiler);
  });
});
