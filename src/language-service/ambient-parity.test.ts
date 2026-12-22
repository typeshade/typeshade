// Verifies: Rule 12.7, Rule 2.1, Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
  isTypeOperatorNode,
  isVariableStatement,
} from 'typescript/ast/is';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { describe, it, expect } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';
import { ROWS_FIRST } from './ambient-parity-rows-first.js';
import { ROWS_SECOND } from './ambient-parity-rows-second.js';
import { SHADE_DTS } from './ambient.js';
import { isLibraryTypeName, LIBRARY_TYPE_NAMES } from '../compiler/ts/type-map.js';
import { isLibraryValueName, LIBRARY_VALUES } from '../compiler/ts/semantic.js';
import { builtinValueNames } from '../compiler/ts/builtin-names.js';
import { compilerRefusal, FS } from './ambient-parity-fixtures.js';

const editorRefusal = (source: string): string | null => {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', source);
  const d = service.getDiagnostics('a.ts');
  return d.length === 0 ? null : `${d[0]!.source} ${String(d[0]!.code)}: ${String(d[0]!.message)}`;
};

const ROWS: readonly (readonly [string, string, 'accept' | 'refuse'])[] = [
  ...ROWS_FIRST,
  ...ROWS_SECOND,
];

describe('the ambient library declares what the compiler lowers, no wider and no narrower', () => {
  it('has rows on both sides, so neither verdict can carry the suite alone', () => {
    expect(ROWS.filter((r) => r[2] === 'accept').length).toBeGreaterThanOrEqual(10);
    expect(ROWS.filter((r) => r[2] === 'refuse').length).toBeGreaterThanOrEqual(5);
  });

  for (const [name, source, verdict] of ROWS) {
    it(`${name}: the editor and the compiler both ${verdict}`, () => {
      const editor = editorRefusal(source);
      const compiler = compilerRefusal(source);
      expect(
        {
          editor: editor === null ? 'accept' : 'refuse',
          compiler: compiler === null ? 'accept' : 'refuse',
        },
        `editor: ${editor ?? '(clean)'}\ncompiler: ${compiler ?? '(clean)'}`,
      ).toEqual({ editor: verdict, compiler: verdict });
    });
  }

  for (const [name, source] of [
    ['vec4(x, v3)', FS('', '  const v = vec3(uv, 1.)\n  const w = vec4(uv.x, v)\n  return w')],
    ['vec4(v2, v2)', FS('', '  const w = vec4(uv, uv)\n  return w')],
    [
      'vec4(mix(c * 0.5, d, 0.5), 1.) beside them',
      FS(
        '',
        '  const c = vec3(uv, 1.)\n  const d = vec3(0.5)\n  return vec4(mix(c * 0.5, d, 0.5), 1.)',
      ),
    ],
    ['vec3(v3), the identity', FS('', '  const v = vec3(uv, 1.)\n  return vec4(vec3(v), 1.)')],
    [
      'vec2u(v2u), the identity',
      FS('', '  const v = vec2u(1, 2)\n  return vec4(vec2(vec2u(v)), 0., 1.)'),
    ],
  ] as const) {
    it(`${name} is accepted by the editor and the compiler (#157)`, () => {
      expect(editorRefusal(source)).toBeNull();
      expect(compilerRefusal(source)).toBeNull();
    });
  }
});

describe('every type the library declares is a name the compiler knows is declared', () => {
  const declared = (): string[] => {
    const sf = parseSourceFile('shade.d.ts', SHADE_DTS);
    const out: string[] = [];
    const walk = (n: Node): void => {
      if (
        (isInterfaceDeclaration(n) ||
          isTypeAliasDeclaration(n) ||
          isClassDeclaration(n) ||
          isEnumDeclaration(n)) &&
        n.name !== undefined
      ) {
        out.push(n.name.text);
      }
      n.forEachChild(walk);
    };
    walk(sf);
    return [...new Set(out)].sort();
  };

  it('each one, and no name the library does not declare', () => {
    const names = declared();
    expect(names.filter((n) => !isLibraryTypeName(n))).toEqual([]);
    expect([...LIBRARY_TYPE_NAMES].filter((n) => !names.includes(n))).toEqual([]);
  });
});

describe('every value the library declares is a name the compiler knows is declared', () => {
  const declared = (): string[] => {
    const sf = parseSourceFile('shade.d.ts', SHADE_DTS);
    const out: string[] = [];
    for (const st of sf.statements) {
      if (isFunctionDeclaration(st) && st.name !== undefined) out.push(st.name.text);
      if (!isVariableStatement(st)) continue;
      for (const d of st.declarationList.declarations) {
        const brand =
          d.type !== undefined &&
          isTypeOperatorNode(d.type) &&
          d.type.operator === SyntaxKind.UniqueKeyword;
        if (isIdentifier(d.name) && !brand) out.push(d.name.text);
      }
    }
    return [...new Set(out)].sort();
  };

  it('each one, and no name the library does not declare', () => {
    const names = declared();
    expect(names.filter((n) => !isLibraryValueName(n))).toEqual([]);
    expect([...LIBRARY_VALUES, ...builtinValueNames()].filter((n) => !names.includes(n))).toEqual(
      [],
    );
  });
});
