// Verifies: Rule 12.7

import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { isRemovedCall } from '../compiler/ts/removed-names.js';
import { COREDEF } from '../core/builtins/coredef.js';
import { claimOf, OVERLAID_COREDEF } from '../core/builtins/overlay.js';
import { HEAD, instancesOf, witnessOf } from '../testing/coredef-witness.js';
import { DECORATOR_NAMES } from './completions/decorator-names.js';
import {
  ATTRIBUTE_DOCS,
  BUILTIN_DOCS,
  FUNCTION_DOCS,
  MATH_MEMBER_DOCS,
  TYPE_DOCS,
} from './docs.js';
import { TypeshadeHost } from './host.js';
import { createTypeshadeLanguageService } from './service.js';

const sectionsOf = (hover: string): string => hover.split('\n\n').slice(1).join('\n\n');
const lineOf = (hover: string | undefined): string => (hover ?? '').split('\n')[1] ?? '';

function open(source: string) {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.shade.ts', source);
  const at = (offset: number) => service.positionAt('a.shade.ts', offset);
  return {
    hover: (offset: number): string | undefined =>
      service.getHover('a.shade.ts', at(offset))?.contents,
    help: (offset: number) => service.getSignatureHelp('a.shade.ts', at(offset)),
    complete: (offset: number) => service.getCompletions('a.shade.ts', at(offset)),
  };
}

const names = Object.keys(FUNCTION_DOCS);
const members = Object.keys(MATH_MEMBER_DOCS);

const rows = OVERLAID_COREDEF.rows.filter(
  (r) =>
    r.kind === 'fn' &&
    claimOf(r, COREDEF.matchers)?.status === 'SUPPORTED' &&
    !isRemovedCall(r.name),
);
const witnesses = rows.map((row, i) => witnessOf(instancesOf(row, COREDEF.matchers)![0]!, i));
const WITNESS_SOURCE = HEAD + witnesses.map((w) => w.text).join('');
const offsets = (() => {
  let base = HEAD.length;
  return witnesses.map((w) => {
    const offset = base + w.text.indexOf(w.call);
    base += w.text.length;
    return offset;
  });
})();

describe('the signature line is one text in the hover and in signature help', () => {
  const editor = open(WITNESS_SOURCE);

  it('is the active signature of signature help, with `function ` before it, at every witnessed call', () => {
    const wrong: string[] = [];
    rows.forEach((row, i) => {
      const offset = offsets[i]!;
      const help = editor.help(offset + row.name.length + 1);
      const hover = lineOf(editor.hover(offset));
      const label = help?.signatures[help.activeSignature]?.label;
      if (label === undefined || `function ${label}` !== hover) wrong.push(`${hover} != ${label}`);
    });
    expect(wrong).toEqual([]);
  }, 120_000);

  it('lists one signature for each form, in the order of the forms', () => {
    const at = rows.findIndex((r) => r.name === 'clamp' && r.params[0]!.type === 'T');
    const offset = offsets[at]!;
    const help = editor.help(offset + 'clamp('.length)!;
    expect(help.signatures.map((s) => s.label)).toHaveLength(2);
    expect(help.signatures[help.activeSignature]!.label).toBe(
      lineOf(editor.hover(offset)).replace('function ', ''),
    );
    expect(help.signatures.map((s) => s.label).join('\n')).not.toMatch(
      /\bnumber\b|Numeric|VecFor|ScalarOf/,
    );
  });

  it('documents a signature with the summary, the admitted types, the result and the links', () => {
    const at = rows.findIndex((r) => r.name === 'clamp' && r.params[0]!.type === 'T');
    const help = editor.help(offsets[at]! + 'clamp('.length)!;
    const documentation = help.signatures[help.activeSignature]!.documentation!;
    expect(documentation).toContain('Clamps `x` to the range [low, high]');
    expect(documentation).toMatch(/`T` is `f32`, `i32` or `u32`\./);
    expect(documentation).toContain('*@returns* —');
    expect(documentation).toContain('*@see* — [WGSL specification](');
    expect(documentation).not.toContain('@param');
    expect(help.signatures[help.activeSignature]!.parameters.map((p) => p.label)).toEqual([
      'x: f32',
      'low: f32',
      'high: f32',
    ]);
    expect(help.signatures[help.activeSignature]!.parameters[0]!.documentation).toBeTruthy();
  });
});

describe('a completion item carries the hover away from a call', () => {
  const lines = [
    '"use typeshade";',
    ...names.map((n, i) => `const v${String(i)} = ${n};`),
    ...members.map((n, i) => `const m${String(i)} = Math.${n};`),
    'export function slot(): f32 { const x = ; return 1.; }',
    'export function member(): f32 { const y = Math.; return 1.; }',
    'export function typed(a: ): f32 { return 1.; }',
  ];
  const source = `${lines.join('\n')}\n`;
  const editor = open(source);
  const hoverOf = (needle: string, skip = 0): string =>
    editor.hover(source.indexOf(needle) + skip)!;
  const items = (needle: string, skip: number) =>
    new Map(editor.complete(source.indexOf(needle) + skip).map((i) => [i.label, i]));

  it('gives the detail of a function, a constructor and a constant as the hover line, for every documented name', () => {
    const expression = items('const x = ;', 'const x = '.length);
    const wrong: string[] = [];
    names.forEach((name, i) => {
      const hover = hoverOf(`const v${String(i)} = ${name};`, `const v${String(i)} = `.length);
      const item = expression.get(name);
      if (item === undefined) return wrong.push(`${name}: no item`);
      if (item.detail !== lineOf(hover)) wrong.push(`${name}: ${item.detail} != ${lineOf(hover)}`);
      if ((item.documentation ?? '') !== sectionsOf(hover)) wrong.push(`${name}: documentation`);
    });
    expect(wrong).toEqual([]);
  });

  it('gives the detail of a Math member as the hover line', () => {
    const member = items('Math.;', 'Math.'.length);
    const wrong: string[] = [];
    members.forEach((name, i) => {
      const hover = hoverOf(
        `const m${String(i)} = Math.${name};`,
        `const m${String(i)} = Math.`.length,
      );
      const item = member.get(name);
      if (item === undefined) return wrong.push(`${name}: no item`);
      if (item.detail !== lineOf(hover)) wrong.push(`${name}: ${item.detail} != ${lineOf(hover)}`);
      if ((item.documentation ?? '') !== sectionsOf(hover)) wrong.push(`${name}: documentation`);
    });
    expect(wrong).toEqual([]);
  });

  it('gives a GPU type the detail and the documentation of its hover', () => {
    const typed = items('a: )', 'a: '.length);
    const uses = `${source}export function use(b: vec2, c: mat4x4): f32 { return 1.; }\n`;
    const withTypes = open(uses);
    for (const name of ['vec2', 'mat4x4']) {
      const hover = withTypes.hover(uses.indexOf(`: ${name}`) + 2)!;
      expect(typed.get(name)?.detail).toBe(lineOf(hover));
      expect(typed.get(name)?.documentation).toBe(sectionsOf(hover));
      expect(typed.get(name)?.detail).toBe(`type ${name}`);
    }
  });

  it('gives an attribute and a built-in value the detail and the documentation of its hover', () => {
    const attributes = open('"use typeshade";\n@\nexport function f(): f32 { return 1.; }\n');
    const found = new Map(
      attributes.complete('"use typeshade";\n@'.length).map((i) => [i.label, i]),
    );
    const hovered = open(
      `"use typeshade";\n${DECORATOR_NAMES.map((n) => `@${n}`).join('\n')}\nexport function f(): f32 { return 1.; }\n`,
    );
    const text = `"use typeshade";\n${DECORATOR_NAMES.map((n) => `@${n}`).join('\n')}\n`;
    for (const name of DECORATOR_NAMES) {
      if (ATTRIBUTE_DOCS[name] === undefined) continue;
      const hover = hovered.hover(text.indexOf(`@${name}\n`) + 2)!;
      expect(found.get(`@${name}`)?.detail, name).toBe(lineOf(hover));
      expect(found.get(`@${name}`)?.documentation, name).toBe(sectionsOf(hover));
    }
    const ids = open('"use typeshade";\nclass C { @builtin("") p: vec4 }\n');
    const idItems = ids.complete('"use typeshade";\nclass C { @builtin("'.length);
    const idSource = '"use typeshade";\nclass C { @builtin("position") p: vec4 }\n';
    const position = open(idSource).hover(idSource.indexOf('position') + 2)!;
    const item = idItems.find((i) => i.label === 'position');
    expect(item?.detail).toBe(lineOf(position));
    expect(item?.documentation).toBe(sectionsOf(position));
    expect(BUILTIN_DOCS.position).toBeDefined();
    expect(TYPE_DOCS.vec2).toBeDefined();
  });
});

describe("TypeScript's readings of the tags of a declaration (Verification plan, item 12)", () => {
  const source = `"use typeshade";\nexport function f(uv: vec2): vec3 { return vec3(uv, 1.); }\n`;
  const host = new TypeshadeHost({});
  host.openDocument('a.shade.ts', source);
  const languageService = ts.createLanguageService(host, ts.createDocumentRegistry());
  const program = languageService.getProgram()!;
  const sourceFile = program.getSourceFile('a.shade.ts')!;
  const call = (function find(node: ts.Node): ts.CallExpression | undefined {
    if (ts.isCallExpression(node) && node.expression.getText(sourceFile) === 'vec3') return node;
    return ts.forEachChild(node, find);
  })(sourceFile)!;
  const signature = program.getTypeChecker().getResolvedSignature(call)!;

  const seeFromParts = (parts: readonly ts.SymbolDisplayPart[]): [string, string] | undefined => {
    const text = parts.find((p) => p.kind === 'linkText')?.text;
    const split = text === undefined ? undefined : /^(\S+)\s+([\s\S]*)$/.exec(text);
    return split === null || split === undefined ? undefined : [split[1]!, split[2]!];
  };

  it('gives no text that starts with a hyphen', () => {
    const quick = languageService.getQuickInfoAtPosition('a.shade.ts', call.getStart(sourceFile))!;
    const help = languageService.getSignatureHelpItems(
      'a.shade.ts',
      call.arguments.pos + 1,
      undefined,
    )!;
    const texts = [
      ...(quick.tags ?? []).map((t) => ts.displayPartsToString(t.text)),
      ...help.items.flatMap((i) => i.tags.map((t) => ts.displayPartsToString(t.text))),
      ...signature.getJsDocTags().map((t) => ts.displayPartsToString(t.text)),
    ];
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter((t) => t.startsWith('-'))).toEqual([]);
  });

  it('gives one url and one text for a @see through the link parts and through the JSDocLink node', () => {
    const declaration = signature.getDeclaration();
    const nodes = ts.getJSDocTags(declaration).filter((t) => t.tagName.text === 'see');
    const fromNodes = nodes.map((tag) => {
      const link = (Array.isArray(tag.comment) ? tag.comment : []).find(ts.isJSDocLink)!;
      const [url, text] = link
        .getText()
        .replace(/^\{@link\s+|\}$/g, '')
        .split(' | ');
      return [url, text];
    });
    const fromParts = signature
      .getJsDocTags()
      .filter((t) => t.name === 'see')
      .map((t) => seeFromParts(t.text ?? []));
    expect(fromNodes.length).toBeGreaterThanOrEqual(2);
    expect<unknown>(fromParts).toEqual(fromNodes);
  });

  it('reads @param and @typeParam as a name and a text', () => {
    const tags = signature.getJsDocTags();
    expect(tags.some((t) => t.name === 'param' && t.text?.[0]?.kind === 'parameterName')).toBe(
      true,
    );
    expect(tags.some((t) => t.name === 'typeParam')).toBe(true);
  });
});

describe('no hover, signature help or completion text holds a @remarks (Verification plan, item 13)', () => {
  it('leaves the specification text for the declaration file', () => {
    const editor = open(WITNESS_SOURCE);
    const texts: string[] = [];
    rows.forEach((row, i) => {
      texts.push(editor.hover(offsets[i]!) ?? '');
      const help = editor.help(offsets[i]! + row.name.length + 1);
      texts.push(...(help?.signatures.map((s) => s.documentation ?? '') ?? []));
    });
    const slot = open('"use typeshade";\nexport function f(): f32 { const x = ; return 1.; }\n');
    texts.push(
      ...slot
        .complete('"use typeshade";\nexport function f(): f32 { const x = '.length)
        .map((item) => `${item.detail ?? ''}\n${item.documentation ?? ''}`),
    );
    expect(texts.filter((t) => /remarks|WGSL specification, §/.test(t))).toEqual([]);
    expect(texts.length).toBeGreaterThan(300);
  }, 120_000);
});
