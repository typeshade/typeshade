// Verifies: Rule 6.9
import { ts } from '../api/index.js';
import { describe, expect, it } from 'vitest';
import { aliasTargetsOf } from '../type-map.js';
import { collectCandidates } from './candidates.js';
import { reachableCandidates } from './inheritance.js';

function reached(source: string): ReadonlySet<string> {
  const sourceFile = ts.createSourceFile('a.shade.ts', source, ts.ScriptTarget.ES2022, true);
  return reachableCandidates(sourceFile, collectCandidates(sourceFile), aliasTargetsOf(sourceFile));
}

const ENTRY = '@fragment export function fs(): location<0, vec4, O> { return vec4(1); }';

describe('the options argument of an attribute type reaches no struct (Rule 6.9)', () => {
  it.each([
    ['an alias', 'type O = { interpolate: "flat" };'],
    ['a chain', 'type O0 = { interpolate: "flat" };\ntype O = O0;'],
    ['an interface', 'interface O { interpolate: "flat" }'],
    [
      'an intersection',
      'type A = { interpolate: "flat" };\ninterface B { invariant: false }\ntype O = A & B;',
    ],
  ])('%s is not reached where it stands as options', (_form, declares) => {
    expect([...reached(`${declares}\n${ENTRY}`)]).toEqual([]);
  });

  it('a builtin position takes its options as an alias without reaching a struct', () => {
    const source =
      'type O = { invariant: true };\n@vertex export function vs(): builtin<"position", O> { return vec4(0); }';
    expect([...reached(source)]).toEqual([]);
  });

  it('a type that is also a value type is reached through that use', () => {
    const source = `type O = { interpolate: "flat" };\nclass UsesO { o: O; }\n${ENTRY}`;
    expect([...reached(source)]).toEqual(['O']);
  });

  it('a struct that stands in the value argument is reached', () => {
    const source =
      'type V = { a: f32 };\ntype O = { interpolate: "flat" };\n' +
      '@fragment export function fs(): location<0, V, O> { return { a: 1 }; }';
    expect([...reached(source)]).toEqual(['V']);
  });
});
