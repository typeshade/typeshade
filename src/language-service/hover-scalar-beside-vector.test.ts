import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../testing/both-halves.js';
import { declaredForms, type DeclaredForm } from '../testing/declared-forms.js';
import { parseFunctionSignature } from './ambient/declared-function.js';
import { createTypeshadeLanguageService } from './service.js';

const URI = 'a.shade.ts';
const SCALAR = /^(number|f32|i32|u32|f64|bool)$/;
const VECTOR = /^(vec|mat)\d[a-z0-9x]*$/;

const forms = declaredForms().filter(
  (f) =>
    f.parameterTypes.some((t) => SCALAR.test(t)) &&
    f.parameterTypes.some((t) => /^(vec|mat)\d/.test(t)),
);

function literalFor(form: DeclaredForm, slot: number): string {
  if (form.parameterTypes[slot] === 'bool') return 'true';
  const name = form.node.parameters[slot]!.name.getText();
  if (/index|component/i.test(name)) return '0';
  return form.parameterTypes.some((t) => /^vec\d[iu]$/.test(t)) ? '2' : '0.5';
}

const held = new Map<string, string>();

function argumentFor(form: DeclaredForm, slot: number): string {
  const type = form.parameterTypes[slot]!.replace(/<E>/, '<f32>');
  if (SCALAR.test(type)) return literalFor(form, slot);
  const known = held.get(type) ?? `p${String(held.size)}`;
  held.set(type, known);
  return known;
}

const calls = forms.map((form, i) => {
  const args = form.parameterTypes.map((_, slot) => argumentFor(form, slot));
  return `  const c${String(i)} = ${form.name}(${args.join(', ')});`;
});

const isResource = (type: string): boolean => /^(texture|sampler)/.test(type);
const declared = [...held];

const source = `"use typeshade";
${declared
  .filter(([type]) => isResource(type))
  .map(([type, name]) => `declare const ${name}: ${type};`)
  .join('\n')}
@fragment export function fs(): vec4 {
${declared
  .filter(([type]) => !isResource(type))
  .map(([type, name]) => `  const ${name} = ${type}();`)
  .join('\n')}
${calls.join('\n')}
  return vec4(0.);
}
`;

const plain = (text: string): string => text.replace(/\s+/g, ' ');

describe('a number literal beside a vector (Rule 12.7)', () => {
  const service = createTypeshadeLanguageService();
  service.openDocument(URI, source);
  const at = (i: number): number =>
    source.indexOf(calls[i]!) + calls[i]!.indexOf(`= ${forms[i]!.name}(`) + 2;

  it('finds the forms, and both halves take a program that calls each one', () => {
    expect(forms.length).toBeGreaterThan(100);
    const halves = bothHalves(source);
    const front = (line: string): boolean => !line.startsWith('typeshade TS8015:');
    expect(halves.compiler.filter(front)).toEqual([]);
    expect(halves.editor.filter(front)).toEqual([]);
  });

  it('shows the types of the form that the parameter texts describe, in the hover and the signature help', () => {
    const wrong: string[] = [];
    forms.forEach((form, i) => {
      const hover = service.getHover(URI, service.positionAt(URI, at(i)))?.contents ?? '';
      const line = hover.split('\n')[1] ?? '';
      const help = service.getSignatureHelp(
        URI,
        service.positionAt(URI, at(i) + form.name.length + 1),
      );
      const signature = help?.signatures[help.activeSignature];
      const label = `function ${signature?.label ?? 'none(): void'}`;
      for (const [place, shown] of [
        ['hover', line],
        ['signature help', label],
      ] as const) {
        const types = parseFunctionSignature(`declare ${shown}`).parameters.map((p) => p.type);
        const agrees = form.parameterTypes.every((type, slot) => {
          if (SCALAR.test(type)) return SCALAR.test(types[slot] ?? '');
          return !VECTOR.test(type) || types[slot] === type;
        });
        if (!agrees)
          wrong.push(`${place} ${form.name}(${form.parameterTypes.join(', ')}): ${shown}`);
      }
      for (const param of form.doc.params)
        if (!plain(hover).includes(plain(param.text)))
          wrong.push(`${form.name}(${form.parameterTypes.join(', ')}): text of ${param.name}`);
    });
    expect(wrong).toEqual([]);
  });
});

const HELPER = (call: string): string => `"use typeshade";
export function f(v: vec3, u: vec3u, d: vec3f64) { return ${call}; }
`;

describe.each([
  ['max(v, 0.5)', 'max(a: vec3, b: f32): vec3'],
  ['min(v, 2.)', 'min(a: vec3, b: f32): vec3'],
  ['max(v, -(1))', 'max(a: vec3, b: f32): vec3'],
  ['max(u, 1 + 2)', 'max(a: vec3u, b: u32): vec3u'],
  ['min(d, 0.5)', 'min(a: vec3f64, b: f64): vec3f64'],
  ['max(v, vec3(0.5))', 'max(a: vec3, b: vec3): vec3'],
])('%s', (call, signature) => {
  it('is the form that the written arguments select, to both halves', () => {
    const halves = bothTake(HELPER(call));
    const name = call.slice(0, call.indexOf('('));
    expect(halves.hover(`${name}(`)?.split('\n')[1]).toBe(`function ${signature}`);
  });
});
