import type { Node, SourceFile, TypeNode } from 'typescript/ast';
import { isFunctionDeclaration, isTypeAliasDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';
import { describe, expect, it } from 'bun:test';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { mapTsTypeToShaderType } from '../type-map.js';

const doubling = (depth: number, leaf = 'f32'): string => {
  const lines = ['"use typeshade";', `type A0 = ${leaf};`];
  for (let i = 1; i <= depth; i++) lines.push(`type A${i} = [A${i - 1}, A${i - 1}];`);
  lines.push(`export function f(a: A${depth}): f32 { return 1; }`);
  return lines.join('\n');
};

const parameterType = (source: string): { type: TypeNode; file: SourceFile } => {
  const file = parseSourceFile('m.shade.ts', source);
  const f = file.statements.find(isFunctionDeclaration)!;
  return { type: f.parameters[0]!.type!, file };
};

const countReads = (node: Node): (() => number) => {
  const kind = node.kind;
  let reads = 0;
  Object.defineProperty(node, 'kind', {
    get: () => {
      reads++;
      return kind;
    },
  });
  return () => reads;
};

const mapCounting = (
  source: string,
): { type: ShaderType | undefined; visits: number; diagnostics: TsCompilerDiagnostic[] } => {
  const { type, file } = parameterType(source);
  const leaf = file.statements.find(isTypeAliasDeclaration)!.type;
  const visits = countReads(leaf);
  const diagnostics: TsCompilerDiagnostic[] = [];
  const mapped = mapTsTypeToShaderType(type, file, diagnostics);
  return { type: mapped, visits: visits(), diagnostics };
};

describe('a type alias used more than once', () => {
  it('is mapped in work that grows with the aliases written, not with the uses expanded', () => {
    const shallow = mapCounting(doubling(8));
    const deep = mapCounting(doubling(16));
    expect(deep.visits).toBeLessThanOrEqual(3 * shallow.visits);
  });

  it('maps to the same type as when each use is expanded on its own', () => {
    const { type } = mapCounting(doubling(3));
    let t = type;
    for (let level = 0; level < 3; level++) {
      expect(t?.kind).toBe('array');
      expect(t?.kind === 'array' ? t.size : undefined).toBe(2);
      t = t?.kind === 'array' ? t.elem : undefined;
    }
    expect(t).toEqual({ kind: 'scalar', scalar: 'f32' });
  });

  it('reports a refused alias as often as a single use does', () => {
    const { diagnostics } = mapCounting(doubling(2, 'string'));
    const once = mapCounting(doubling(0, 'string')).diagnostics;
    expect(once.length).toBeGreaterThan(0);
    expect(diagnostics.map((d) => d.code)).toEqual(once.map((d) => d.code));
  });
});
