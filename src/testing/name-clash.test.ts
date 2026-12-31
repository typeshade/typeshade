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

const FIXED = 'If compile() refuses the pair now, remove it from TAKEN_BY_COMPILE_ALONE.';

const OTHER_KINDS: readonly Kind[] = [
  'arrow',
  'function',
  'exported function',
  'class',
  'enum',
  'namespace',
  'import',
];

const TAKEN_BY_COMPILE_ALONE: Readonly<Partial<Record<Kind, readonly Kind[]>>> = {
  constant: OTHER_KINDS,
  variable: OTHER_KINDS,
  'workgroup variable': OTHER_KINDS,
  binding: OTHER_KINDS,
  arrow: ['arrow', 'class', 'enum', 'namespace', 'import'],
  function: ['class', 'enum', 'import'],
  'exported function': ['class', 'enum', 'namespace', 'import'],
  class: ['enum', 'alias', 'import'],
  enum: ['interface', 'alias', 'import'],
  namespace: ['import'],
  interface: ['alias'],
  alias: ['alias'],
  import: ['import'],
};

const PAIRS = KINDS.flatMap((first, i) =>
  KINDS.slice(i).map((second) => ({ first, second, ...refusals(programOf(first, second)) })),
);

describe('two declarations of one name at the top of a file', () => {
  for (const kind of KINDS) {
    it(`${kind}: only the editor refuses the known pairs`, () => {
      const alone = PAIRS.filter((p) => p.first === kind && p.editor && !p.compiler);
      expect(
        alone.map((p) => p.second),
        FIXED,
      ).toEqual([...(TAKEN_BY_COMPILE_ALONE[kind] ?? [])]);
    });
  }

  it('compile() refuses no pair that the editor takes', () => {
    expect(PAIRS.filter((p) => p.compiler && !p.editor)).toEqual([]);
  });

  it('has pairs that both halves refuse, and pairs that both take', () => {
    expect(PAIRS.filter((p) => p.compiler && p.editor).length).toBeGreaterThan(10);
    expect(PAIRS.filter((p) => !p.compiler && !p.editor).length).toBeGreaterThan(0);
  });
});
