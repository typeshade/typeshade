import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mock } from 'bun:test';
import * as useInferenceModule from './use-inference.js';
import { bothTake } from '../../testing/both-halves.js';
import { compileTsSource } from './source-file.js';

const passes = vi.hoisted(() => ({ count: 0 }));

const useInferenceReal = { ...useInferenceModule };
mock.module('./use-inference.js', () => {
  const actual = useInferenceReal;
  return {
    ...actual,
    beginUseInferencePass: (...args: Parameters<typeof actual.beginUseInferencePass>) => {
      passes.count++;
      return actual.beginUseInferencePass(...args);
    },
  };
});

const compute = (decl: string, body: string, extra = ''): string => `"use typeshade";
${decl}
${extra}
@compute([64])
export function main(gid: builtin<"global_invocation_id">) {
  ${body}
}
`;

const DECLARATIONS = 'declare const xs: storage<f32[]>;\ndeclare const out: storage<f32[]>;';
const READS_AND_WRITES = compute(DECLARATIONS, 'out[gid.x] = xs[gid.x];');

const ONE_PASS: Readonly<Record<string, string>> = {
  'one binding read and one written': READS_AND_WRITES,
  'every binding only read': compute(
    'declare const xs: storage<f32[]>;',
    'if (xs[gid.x] > 0.) { return; }',
  ),
  'every binding written': compute('declare const xs: storage<f32[]>;', 'xs[gid.x] = 1.;'),
  'a binding written through a helper': compute(
    DECLARATIONS,
    'put(gid.x, xs[gid.x]);',
    'function put(i: u32, v: f32) { out[i] = v; }',
  ),
  'an atomic binding that is only loaded': compute(
    'declare const xs: storage<array<atomic<u32>>>;\ndeclare const out: storage<u32[]>;',
    'out[gid.x] = atomicLoad(xs[0]);',
  ),
};

const DEAD_WRITER = compute(
  DECLARATIONS,
  'out[gid.x] = xs[gid.x];',
  'function unused() { xs[0] = 1.; }',
);

const passesOf = (source: string): number => {
  passes.count = 0;
  compileTsSource(source);
  return passes.count;
};

describe('a module with inferred storage access settles in one pass (issue 1794)', () => {
  beforeEach(() => {
    passes.count = 0;
  });

  for (const [kind, source] of Object.entries(ONE_PASS)) {
    it(`compiles in one pass: ${kind}`, () => {
      expect(passesOf(source)).toBe(1);
    });
  }

  for (const [kind, source] of Object.entries(ONE_PASS)) {
    it(`gives what the written access gives: ${kind}`, () => {
      const inferred = bothTake(source).result;
      const written = source.replace(
        /declare const (\w+): storage<(.*)>;/g,
        (_, name: string, type: string) => {
          const access = inferred.module.bindings.find((b) => b.name === name)!.access!;
          return `declare const ${name}: storage<${type}, "${access}">;`;
        },
      );
      const explicit = bothTake(written).result;
      expect(inferred.wgsl).toBe(explicit.wgsl);
      expect(inferred.module.bindings).toStrictEqual(explicit.module.bindings);
    });
  }

  it('compiles in one pass when only a dead function writes a binding, and drops it', () => {
    expect(passesOf(DEAD_WRITER)).toBe(1);
    expect(bothTake(DEAD_WRITER).result.wgsl).toBe(bothTake(READS_AND_WRITES).result.wgsl);
  });

  it('gives the declaration symbol of each binding its settled access', () => {
    const { symbols } = compileTsSource(READS_AND_WRITES);
    const mutable = symbols.filter((s) => s.kind === 'binding').map((s) => [s.name, s.mutable]);
    expect(mutable).toStrictEqual([
      ['xs', false],
      ['out', true],
    ]);
  });

  it('names the settled access in a refusal of the declaration', () => {
    const source = compute(
      'declare let xs: storage<f32[]>;\ndeclare const out: storage<f32[]>;',
      'out[gid.x] = xs[gid.x];',
    );
    const messages = compileTsSource(source).diagnostics.map((d) => d.message);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('declare const xs: storage<f32[], "read">');
  });
});
