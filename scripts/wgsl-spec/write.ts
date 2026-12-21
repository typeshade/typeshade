import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Anchors } from './anchors.js';
import type { FunctionText, SpecOverload } from './functions.js';

const LINE_BUDGET = 380;

export function quote(text: string): string {
  const escaped = text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `'${escaped}'`;
}

function key(name: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : quote(name);
}

function record(name: string, type: string, entries: Record<string, string>): string[] {
  return [
    `export const ${name}: ${type} = {`,
    ...Object.entries(entries).map(([k, v]) => `  ${key(k)}: ${quote(v)},`),
    '};',
  ];
}

export function anchorsModule(commit: string, anchors: Anchors): string {
  const type = 'Readonly<Record<string, string>>';
  const lines = [
    `export const WGSL_SPEC_COMMIT = ${quote(commit)};`,
    '',
    ...record('WGSL_FUNCTION_ANCHORS', type, anchors.functions),
    '',
    ...record('WGSL_TYPE_ANCHORS', type, anchors.types),
    '',
    ...record('WGSL_ATTRIBUTE_ANCHORS', type, anchors.attributes),
    '',
    ...record('WGSL_BUILTIN_VALUE_ANCHORS', type, anchors.builtinValues),
  ];
  return `${lines.join('\n')}\n`;
}

function overloadLine(o: SpecOverload): string {
  return `    { signature: ${quote(o.signature)}, parameterization: ${quote(o.parameterization)}, description: ${quote(o.description)} },`;
}

function entryLines(name: string, text: FunctionText): string[] {
  return [`  ${key(name)}: [`, ...text.overloads.map(overloadLine), '  ],'];
}

export interface Part {
  readonly file: string;
  readonly constant: string;
  readonly text: string;
}

export function descriptionParts(texts: ReadonlyMap<string, FunctionText>): Part[] {
  const families = new Map<string, [string, FunctionText][]>();
  for (const entry of [...texts.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const list = families.get(entry[1].family) ?? [];
    list.push(entry);
    families.set(entry[1].family, list);
  }
  const parts: Part[] = [];
  for (const [family, entries] of [...families.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const chunks: string[][] = [];
    let current: string[] = [];
    for (const [name, text] of entries) {
      const lines = entryLines(name, text);
      if (current.length > 0 && current.length + lines.length > LINE_BUDGET) {
        chunks.push(current);
        current = [];
      }
      current.push(...lines);
    }
    chunks.push(current);
    chunks.forEach((chunk, i) => {
      const file = chunks.length === 1 ? family : `${family}-${String(i + 1)}`;
      const constant = `WGSL_SPEC_${file.toUpperCase().replace(/-/g, '_')}`;
      const text = [
        "import type { WgslSpecFunctions } from '../types.js';",
        '',
        `export const ${constant}: WgslSpecFunctions = {`,
        ...chunk,
        '};',
      ].join('\n');
      parts.push({ file, constant, text: `${text}\n` });
    });
  }
  return parts;
}

export function descriptionsModule(parts: readonly Part[], notice: string): string {
  const lines = [
    "import type { WgslSpecDescriptions } from './types.js';",
    "import { WGSL_SPEC_COMMIT } from './anchors.js';",
    ...parts.map((p) => `import { ${p.constant} } from './descriptions/${p.file}.js';`),
    '',
    `export const WGSL_SPEC_NOTICE = ${quote(notice)};`,
    '',
    'export const WGSL_SPEC_DESCRIPTIONS: WgslSpecDescriptions = {',
    '  notice: WGSL_SPEC_NOTICE,',
    '  commit: WGSL_SPEC_COMMIT,',
    '  functions: {',
    ...parts.map((p) => `    ...${p.constant},`),
    '  },',
    '};',
  ];
  return `${lines.join('\n')}\n`;
}

export function writeDescriptionParts(dir: string, parts: readonly Part[]): void {
  mkdirSync(dir, { recursive: true });
  for (const old of readdirSync(dir)) rmSync(join(dir, old));
  for (const part of parts) writeFileSync(join(dir, `${part.file}.ts`), part.text);
}

export function ensureIgnored(file: string, entries: readonly string[], note: string): void {
  const current = readFileSync(file, 'utf8');
  const missing = entries.filter((e) => !current.split('\n').includes(e));
  if (missing.length === 0) return;
  writeFileSync(file, `${current.replace(/\n*$/, '\n')}\n${note}\n${missing.join('\n')}\n`);
}
