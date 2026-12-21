import { getTextOfJSDocComment } from 'typescript/ast';
import type {
  FunctionDeclaration,
  Identifier,
  InterfaceDeclaration,
  JSDoc,
  Node,
  TypeAliasDeclaration,
} from 'typescript/ast';
import {
  isFunctionDeclaration,
  isInterfaceDeclaration,
  isMethodSignatureDeclaration,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { CompilerOptions, Symbol } from 'typescript/sync';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { describe, expect, it } from 'vitest';
import { bothTake } from '../testing/both-halves.js';
import { AMBIENT_LIB_FILE_TEXT, SHADE_DTS, WGSL_BUILTIN_NAMES } from './ambient.js';
import {
  ATTRIBUTE_DOCS,
  ATTRIBUTE_TYPE_DOCS,
  BUILTIN_DOCS,
  CONSTANT_DOCS,
  FUNCTION_DOCS,
  MATH_MEMBER_DOCS,
  TYPE_DOCS,
} from './docs.js';
import {
  wgslAttributeAnchor,
  wgslBuiltinValueAnchor,
  wgslTypeAnchor,
} from './ambient/reference-links.js';
import { WGSL_SPEC_NOTICE } from './wgsl-spec/descriptions.js';

const source = parseSourceFile('shade.d.ts', SHADE_DTS);
const REFERENCE_LINE = '/// <reference no-default-lib="true"/>';
const SPEC = 'https://gpuweb.github.io/gpuweb/wgsl/#';
const MDN = 'https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math';
const SITE = 'https://typeshade.dev/reference/';

const HELPER_TYPES = ['ScalarOf', 'VecFor2', 'VecFor3', 'VecFor4', 'Numeric', 'Vec64Any'];
const flatten = (text: string): string => text.replace(/\s+/g, ' ').trim();

interface Block {
  readonly summary: string;
  readonly tags: readonly { readonly tag: string; readonly text: string }[];
  readonly raw: string;
}

function blockOf(node: Node): Block | undefined {
  const docs = (node as { jsDoc?: JSDoc[] }).jsDoc;
  const doc = docs?.at(-1);
  if (doc === undefined) return undefined;
  const raw = doc.getText(source);
  const tags = (doc.tags ?? []).map((t) => ({
    tag: t.tagName.text,
    text: flatten(source.text.slice(t.tagName.end, t.end).replace(/^\s*\*\s?/gm, ' ')),
  }));
  return { summary: flatten(getTextOfJSDocComment(doc.comment) ?? ''), tags, raw };
}

const typeDeclarations = new Map<string, TypeAliasDeclaration | InterfaceDeclaration>();
for (const statement of source.statements) {
  if (
    (isTypeAliasDeclaration(statement) || isInterfaceDeclaration(statement)) &&
    !typeDeclarations.has(statement.name.text)
  )
    typeDeclarations.set(statement.name.text, statement);
}

const tagsOf = (block: Block, tag: string): readonly string[] =>
  block.tags.filter((t) => t.tag === tag).map((t) => t.text);

const typeParameterNames = (node: TypeAliasDeclaration | InterfaceDeclaration): string[] =>
  (node.typeParameters ?? []).map((p) => p.name.text);

function links(block: Block): string[] {
  return tagsOf(block, 'see').map((t) => /\{@link (\S+) \| ([^}]+)\}/.exec(t)![1]!);
}

describe('the TSDoc of a type of the ambient library', () => {
  it.each(Object.keys(TYPE_DOCS))(
    '%s has its summary, its type parameters and its links',
    (name) => {
      const node = typeDeclarations.get(name)!;
      expect(node, name).toBeDefined();
      const block = blockOf(node)!;
      expect(block.summary, name).toBe(flatten(TYPE_DOCS[name]!));
      expect(
        tagsOf(block, 'typeParam').map((t) => t.split(' ')[0]),
        name,
      ).toEqual(typeParameterNames(node));
      const anchor = wgslTypeAnchor(name);
      expect(links(block), name).toEqual([
        ...(anchor === undefined ? [] : [`${SPEC}${anchor}`]),
        `${SITE}types/${name}/`,
      ]);
    },
  );

  it('links a vector alias to the section of its base type, and an f64 type to the reference only', () => {
    expect(links(blockOf(typeDeclarations.get('vec3f')!)!)[0]).toBe(`${SPEC}vector-types`);
    expect(links(blockOf(typeDeclarations.get('mat4x2f')!)!)[0]).toBe(`${SPEC}matrix-types`);
    expect(links(blockOf(typeDeclarations.get('vec3f64')!)!)).toEqual([`${SITE}types/vec3f64/`]);
    expect(links(blockOf(typeDeclarations.get('workgroup')!)!)).toEqual([
      `${SITE}types/workgroup/`,
    ]);
  });
});

describe('the TSDoc of the attribute types', () => {
  it.each(['builtin', 'location'])(
    '%s has its summary, its type parameters and its links',
    (name) => {
      const node = typeDeclarations.get(name)!;
      const block = blockOf(node)!;
      expect(block.summary.startsWith(flatten(ATTRIBUTE_TYPE_DOCS[name]!))).toBe(true);
      expect(tagsOf(block, 'typeParam').map((t) => t.split(' ')[0])).toEqual(
        typeParameterNames(node),
      );
      expect(tagsOf(block, 'example')).toHaveLength(1);
      expect(links(block)).toEqual([
        `${SPEC}${wgslAttributeAnchor(name)}`,
        `${SITE}attributes/${name}/`,
      ]);
    },
  );

  it('builtin names each built-in value with the section that WGSL gives it', () => {
    const block = blockOf(typeDeclarations.get('builtin')!)!;
    for (const id of WGSL_BUILTIN_NAMES) {
      expect(block.raw, id).toContain(`\`"${id}"\`: {@link ${SPEC}${wgslBuiltinValueAnchor(id)} |`);
      expect(block.raw, id).toContain(`${SITE}builtin-values/${id}/`);
    }
  });

  it('writes the type location over several lines, as the proposal shows it', () => {
    const start = SHADE_DTS.indexOf('type location<\n  I extends number,\n  T,\n  O extends {\n');
    expect(start).toBeGreaterThan(0);
    expect(SHADE_DTS.slice(start)).toContain(
      '\n    readonly blend_src?: 0 | 1\n  } = {},\n> = T\n',
    );
  });

  it('writes no line of a type declaration over 100 columns', () => {
    for (const name of [...Object.keys(TYPE_DOCS), 'builtin', 'location', ...HELPER_TYPES]) {
      const node = typeDeclarations.get(name)!;
      for (const line of node.getText(source).split('\n'))
        expect(line.length, `${name}: ${line}`).toBeLessThanOrEqual(100);
    }
  });

  it('compiles each example, for the compiler and for the editor', () => {
    for (const name of ['builtin', 'location']) {
      const example = /```ts\n([\s\S]*?)\n```/.exec(
        blockOf(typeDeclarations.get(name)!)!.raw.replace(/^\s*\* ?/gm, ''),
      )![1]!;
      bothTake(`"use typeshade";\n@fragment ${example}\n`, { fileName: `${name}.shade.ts` });
    }
  });
});

describe('the TSDoc of the decorators', () => {
  const decorators = source.statements.filter(
    (s): s is FunctionDeclaration =>
      isFunctionDeclaration(s) &&
      s.name !== undefined &&
      Object.hasOwn(ATTRIBUTE_DOCS, s.name.text),
  );

  it('are the nine declarations of the table, the compute call form and bare form apart', () => {
    expect(decorators.map((d) => d.name!.text).sort()).toEqual(
      [...Object.keys(ATTRIBUTE_DOCS), 'compute'].sort(),
    );
  });

  it('each has a summary, a @param for each parameter and the attribute links', () => {
    for (const d of decorators) {
      const name = d.name!.text;
      const block = blockOf(d)!;
      expect(block.summary, name).toBe(flatten(ATTRIBUTE_DOCS[name]!));
      expect(
        tagsOf(block, 'param').map((t) => t.split(' ')[0]),
        name,
      ).toEqual(d.parameters.map((p) => (p.name as Identifier).text));
      expect(links(block), name).toEqual([
        `${SPEC}${wgslAttributeAnchor(name)}`,
        `${SITE}attributes/${name}/`,
      ]);
    }
  });
});

describe('the TSDoc of Math', () => {
  const mathObject = source.statements.find(
    (s): s is InterfaceDeclaration => isInterfaceDeclaration(s) && s.name.text === 'MathObject',
  )!;

  it('documents the object with the ECMAScript link and the index of the reference', () => {
    const declaration = source.statements.find(
      (s) => isVariableStatement(s) && s.declarationList.declarations[0]!.name.getText() === 'Math',
    )!;
    const block = blockOf(declaration)!;
    expect(block.summary).toBe(
      'The ECMAScript `Math` object. Each member takes and returns scalars, and lowers to the WGSL builtin of the same meaning.',
    );
    expect(links(block)).toEqual([MDN, `${SITE}math/`]);
  });

  it('documents each member: summary, each parameter, the result, the two links', () => {
    expect(mathObject.members.length).toBeGreaterThan(40);
    for (const member of mathObject.members) {
      const name = ((member as { readonly name?: Node }).name as Identifier).text;
      const block = blockOf(member)!;
      expect(block, name).toBeDefined();
      expect(MATH_MEMBER_DOCS[name], name).toBeDefined();
      expect(links(block), name).toEqual([`${MDN}/${name}`, `${SITE}math/${name}/`]);
      if (isMethodSignatureDeclaration(member)) {
        expect(
          tagsOf(block, 'param').map((t) => t.split(' ')[0]),
          name,
        ).toEqual(member.parameters.map((p) => (p.name as Identifier).text));
        expect(tagsOf(block, 'returns'), name).toHaveLength(1);
      } else {
        expect(tagsOf(block, 'param'), name).toEqual([]);
      }
    }
  });

  it('writes Math.sin as the proposal shows it, with the specification text of sin', () => {
    const sin = mathObject.members.find(
      (m) => ((m as { readonly name?: Node }).name as Identifier).text === 'sin',
    )!;
    const block = blockOf(sin)!;
    expect(block.summary).toBe(flatten(MATH_MEMBER_DOCS['sin']!));
    expect(tagsOf(block, 'param')).toEqual(['x An angle in radians.']);
    expect(tagsOf(block, 'returns')).toEqual(['The sine of `x`, of the type of `x`.']);
    expect(tagsOf(block, 'remarks')[0]).toMatch(/^WGSL specification, § `sin`/);
  });

  it('gives no @remarks to a member that no WGSL builtin has', () => {
    for (const name of ['log10', 'log1p', 'expm1', 'cbrt', 'hypot', 'random', 'fround', 'PI']) {
      const member = mathObject.members.find(
        (m) => ((m as { readonly name?: Node }).name as Identifier).text === name,
      )!;
      expect(tagsOf(blockOf(member)!, 'remarks'), name).toEqual([]);
    }
  });

  it('writes no line of a member over 100 columns, links apart', () => {
    for (const line of mathObject.getText(source).split('\n')) {
      if (!line.includes('https://')) expect(line.length, line).toBeLessThanOrEqual(100);
    }
  });
});

describe('the TSDoc of the helper types, the constants and the file', () => {
  it('each helper type names the TypeShade types that it stands for', () => {
    for (const name of HELPER_TYPES)
      expect(blockOf(typeDeclarations.get(name)!), name).toBeDefined();
    const vec3 = blockOf(typeDeclarations.get('VecFor3')!)!;
    expect(vec3.summary).toBe(
      'The `vec3` type whose component type is `T`: `vec3u` for `u32`, `vec3i` for `i32`, `vec3f64` for `f64`, `vec3b` for `bool`, and `vec3` otherwise.',
    );
    expect(tagsOf(vec3, 'typeParam')).toEqual(['T The component type.']);
    const scalar = blockOf(typeDeclarations.get('ScalarOf')!)!;
    expect(scalar.summary).toContain('`f32`, `i32`, `u32` or `f64`');
    expect(tagsOf(scalar, 'typeParam').map((t) => t.split(' ')[0])).toEqual(['A', 'B', 'C']);
  });

  it('the language constants carry the reference link only', () => {
    for (const name of Object.keys(CONSTANT_DOCS)) {
      const statement = source.statements.find(
        (s) => isVariableStatement(s) && s.declarationList.declarations[0]!.name.getText() === name,
      )!;
      const block = blockOf(statement)!;
      expect(block.summary, name).toBe(flatten(CONSTANT_DOCS[name]!));
      expect(links(block), name).toEqual([`${SITE}constants/${name}/`]);
    }
  });

  it('adds no helper type name', () => {
    const declared = [...typeDeclarations.keys()].filter((n) => /^[A-Z]/.test(n));
    for (const name of HELPER_TYPES) expect(declared).toContain(name);
  });

  it('holds no parameter named a and a digit, and no type parameter named P and a digit', () => {
    expect(SHADE_DTS).not.toMatch(/\ba\d+\b/);
    expect(SHADE_DTS).not.toMatch(/\bP\d+\b/);
  });

  it('every page link is a page of the reference that its table has', () => {
    const tables: Readonly<Record<string, Readonly<Record<string, string>>>> = {
      types: TYPE_DOCS,
      attributes: ATTRIBUTE_DOCS,
      'builtin-values': BUILTIN_DOCS,
      functions: FUNCTION_DOCS,
      constants: CONSTANT_DOCS,
      math: MATH_MEMBER_DOCS,
    };
    const pages = SHADE_DTS.match(/https:\/\/typeshade\.dev\/reference\/[^\s|}]+/g) ?? [];
    expect(pages.length).toBeGreaterThan(100);
    for (const page of pages) {
      if (page === `${SITE}math/`) continue;
      const match = /^https:\/\/typeshade\.dev\/reference\/([\w-]+)\/(\w+)\/$/.exec(page);
      expect(match, page).not.toBeNull();
      expect(Object.hasOwn(tables[match![1]!] ?? {}, match![2]!), page).toBe(true);
    }
  });
});

describe('the notice of the specification at the head of the file', () => {
  const block = /^\/\*[\s\S]*?\*\//.exec(SHADE_DTS)![0];

  it('SHADE_DTS starts with a plain block comment, not a doc comment', () => {
    expect(SHADE_DTS.startsWith('/*\n * ')).toBe(true);
    expect(SHADE_DTS.startsWith('/**')).toBe(false);
  });

  it('AMBIENT_LIB_FILE_TEXT starts with the reference line, then that block', () => {
    expect(AMBIENT_LIB_FILE_TEXT.startsWith(`${REFERENCE_LINE}\n${block}\n`)).toBe(true);
  });

  it('the block holds the whole notice of the specification', () => {
    expect(flatten(block.replace(/^\/\*|\*\/$/g, '').replace(/^ \*/gm, ''))).toBe(
      flatten(WGSL_SPEC_NOTICE),
    );
    expect(block.split('\n').every((line) => line.length <= 100)).toBe(true);
  });

  it('f32Tag has no documentation', () => {
    const fileName = '/shade.d.ts';
    const options: CompilerOptions = { noLib: true, types: [], noEmit: true };
    const host = ts.createCompilerHost(options);
    const read = host.getSourceFile.bind(host);
    host.getSourceFile = (name, languageVersion, ...rest) =>
      name === fileName ? parseSourceFile(name, SHADE_DTS) : read(name, languageVersion, ...rest);
    const fileExists = host.fileExists.bind(host);
    host.fileExists = (name) => name === fileName || fileExists(name);
    const program = ts.createProgram([fileName], options, host);
    const checker = program.getTypeChecker();
    const file = program.getSourceFile(fileName)!;
    const symbolOf = (name: string): Symbol =>
      checker
        .getSymbolsInScope(file, SymbolFlags.Value | SymbolFlags.Type)
        .find((s) => s.name === name)!;
    expect(symbolOf('f32Tag').getDocumentationComment(checker)).toEqual([]);
    expect(symbolOf('f32Tag').getJsDocTags(checker)).toEqual([]);
  });
});
