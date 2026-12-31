// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { createTypeshadeLanguageService } from '../language-service/service.js';

const DECLARATIONS = {
  constant: 'const N: f32 = 1.;',
  variable: 'let N: f32 = 1.;',
  'workgroup variable': 'let N: workgroup<f32>;',
  binding: 'declare const N: uniform<f32>;',
  arrow: 'const N = (): f32 => 1.;',
  function: 'function N(): f32 { return 1.; }',
  'exported function': 'export function N(): f32 { return 1.; }',
  class: 'class N { a: f32 = 1.; }',
  enum: 'enum N { A = 1 }',
  namespace: 'namespace N { export const a: f32 = 1.; }',
  interface: 'interface N { a: f32 }',
  alias: 'type N = f32;',
  import: "import { N } from './b.shade.ts';",
};
type Kind = keyof typeof DECLARATIONS;
const KINDS = Object.keys(DECLARATIONS) as Kind[];

const FILE = '/p/a.shade.ts';
const LIB = '"use typeshade";\nexport const N: f32 = 1.;\n';
const readDocument = (name: string): string | undefined =>
  name === '/p/b.shade.ts' ? LIB : undefined;

const programOf = (first: Kind, second: Kind): string =>
  [
    '"use typeshade";',
    ...[first, second].sort((a, b) => Number(b === 'import') - Number(a === 'import')).map(declare),
    'export function f(): f32 { return 1.; }',
  ].join('\n');

const declare = (kind: Kind): string => DECLARATIONS[kind];

const service = createTypeshadeLanguageService({ readDocument });
let version = 0;

function refusals(source: string): { compiler: boolean; editor: boolean } {
  const { diagnostics } = compile(source, { fileName: FILE, readDocument });
  version += 1;
  service.openDocument(FILE, source, version);
  return {
    compiler: diagnostics.some((d) => d.category === 'error'),
    editor: service.getDiagnostics(FILE).some((d) => d.severity === 'error'),
  };
}

const PAIRS = KINDS.flatMap((first, i) =>
  KINDS.slice(i).map((second) => ({ first, second, ...refusals(programOf(first, second)) })),
);

const MERGED: Readonly<Partial<Record<Kind, readonly Kind[]>>> = {
  constant: ['interface', 'alias'],
  variable: ['interface', 'alias'],
  'workgroup variable': ['interface', 'alias'],
  binding: ['interface', 'alias'],
  arrow: ['interface', 'alias'],
  function: ['namespace', 'interface', 'alias'],
  'exported function': ['interface', 'alias'],
  class: ['namespace'],
  enum: ['namespace'],
  namespace: ['interface', 'alias'],
  interface: ['import'],
  alias: ['import'],
};

describe('two declarations of one name at the top of a file', () => {
  it('both halves refuse the same pairs', () => {
    expect(PAIRS.filter((p) => p.compiler !== p.editor)).toEqual([]);
  });

  for (const kind of KINDS)
    it(`${kind}: both halves take the pairs that are two things`, () => {
      const taken = PAIRS.filter((p) => p.first === kind && !p.compiler);
      expect(taken.map((p) => p.second)).toEqual([...(MERGED[kind] ?? [])]);
    });
});
