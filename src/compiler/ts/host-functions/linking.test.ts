// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { reflect } from '../../../core/reflect.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const D = '"use typeshade";\n';

const FILES: Readonly<Record<string, string>> = {
  'lib.shade.ts': `${D}export declare function project(p: vec2): vec4;
export declare function unused(): f32;
`,
  'same.shade.ts': `${D}export declare function project(at: vec2f): vec4f;\n`,
  'other.shade.ts': `${D}export declare function project(p: vec3): vec4;
export function flat(p: vec3): vec4 { return project(p); }
`,
  'own.shade.ts': `${D}export function project(p: vec2): vec4 { return vec4(p, 0., 1.); }\n`,
};

const readDocument = (file: string): string | undefined => FILES[file.replace(/^.*\//, '')];

const options = { fileName: '/app/a.shade.ts', compile: { readDocument } };

const entry = (imports: string, value: string): string => `${D}${imports}
interface VsOut { pos: builtin<"position">; }
@vertex
export function vs(p: location<0, vec2>): VsOut { return { pos: ${value} }; }
`;

const namesOf = (module: Parameters<typeof reflect>[0]): string[] =>
  reflect(module).requires.map((r) => r.wgsl);

describe('a host function and another file (D4)', () => {
  it('is imported, and only what the module calls is required', () => {
    const { result } = bothTake(
      entry("import { project as p3, unused } from './lib.shade.ts';", 'p3(p)'),
      options,
    );
    expect(result.wgsl).toContain('project(p)');
    expect(namesOf(result.module)).toEqual(['project']);
  });

  it('is one symbol in two files with one signature', () => {
    const { result } = bothTake(
      entry(
        "import { project } from './lib.shade.ts';\nimport { project as b } from './same.shade.ts';",
        'project(p) + b(p)',
      ),
      options,
    );
    expect(result.wgsl!.match(/\bproject\(p\)/g)).toHaveLength(2);
    expect(namesOf(result.module)).toEqual(['project']);
  });

  it('is refused with two signatures', () => {
    bothRefuse(
      entry(
        "import { project } from './lib.shade.ts';\nimport { flat } from './other.shade.ts';",
        'project(p) + flat(vec3(p, 0.))',
      ),
      'TS8023',
      '"/app/lib.shade.ts" and "/app/other.shade.ts" declare "project" with two signatures, and the host has one function "project": make the two declarations the same.',
      options,
    );
  });

  it("keeps the host's name, and a function of another file gives way", () => {
    const { result } = bothTake(
      entry(
        "import { project } from './lib.shade.ts';\nimport { project as mine } from './own.shade.ts';",
        'project(p) + mine(p)',
      ),
      options,
    );
    expect(result.wgsl).toContain('project(p)');
    expect(namesOf(result.module)).toEqual(['project']);
  });
});
