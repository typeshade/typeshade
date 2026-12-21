import { toMarkdown, type ConvertContext } from './convert.js';

export interface SpecOverload {
  readonly signature: string;
  readonly parameterization: string;
  readonly description: string;
}

export interface FunctionText {
  readonly family: string;
  readonly overloads: SpecOverload[];
}

export interface FunctionReading {
  readonly texts: Map<string, FunctionText>;
  readonly ids: Map<string, string>;
  readonly proseOnly: string[];
  readonly withoutText: string[];
}

interface Section {
  readonly name: string;
  readonly id: string;
  readonly family: string;
  readonly body: string[];
}

interface Draft {
  signature: string;
  parameterization: string;
  description: string;
}

const HEADING = /^(#{1,6}) /;
const FUNCTION_HEADING = /^#{2,6} `\w+`[^#]*#{2,6} \{#[\w-]+\}\s*$/;

export function readMacros(lines: readonly string[]): Record<string, string> {
  const macros: Record<string, string> = {};
  for (const line of lines.slice(0, 80)) {
    const m = /^Text Macro: (\w+) (.*)$/.exec(line);
    if (m !== null) macros[m[1] ?? ''] = m[2] ?? '';
  }
  return macros;
}

function sectionsOf(lines: readonly string[]): Section[] {
  const open = lines.findIndex((l) => /^# .*\{#builtin-functions\}\s*$/.test(l));
  let close = lines.findIndex((l, i) => i > open && /^# /.test(l));
  if (close < 0) close = lines.length;
  const sections: Section[] = [];
  let family = '';
  for (let i = open; i < close; i++) {
    const line = lines[i] ?? '';
    const familyMatch = /^## .*\{#([\w-]+?)-builtin-functions?\}\s*$/.exec(line);
    if (familyMatch !== null) family = familyMatch[1] ?? '';
    const m = /^(#{2,6}) `(\w+)`[^#]*#{2,6} \{#([\w-]+)\}\s*$/.exec(line);
    if (m === null) continue;
    const level = (m[1] ?? '').length;
    let end = i + 1;
    while (end < close) {
      const h = HEADING.exec(lines[end] ?? '');
      if (h !== null && (h[1] ?? '').length <= level) break;
      if (FUNCTION_HEADING.test(lines[end] ?? '')) break;
      end += 1;
    }
    sections.push({ name: m[2] ?? '', id: m[3] ?? '', family, body: lines.slice(i + 1, end) });
  }
  return sections;
}

function signaturesOf(block: string, where: string): string[] {
  const text = block.replace(/<\/?xmp[^>]*>/g, ' ');
  const found: string[] = [];
  for (const m of text.matchAll(/\bfn\s+[A-Za-z_]\w*\s*[<(]/g)) {
    const from = m.index ?? 0;
    const open = text.indexOf('(', from);
    let depth = 0;
    let close = open;
    for (; close < text.length; close++) {
      if (text[close] === '(') depth += 1;
      if (text[close] === ')') depth -= 1;
      if (depth === 0) break;
    }
    const tail = /^[ \t]*(->[^\n]*)?/.exec(text.slice(close + 1))?.[0] ?? '';
    const signature = text
      .slice(from, close + 1 + tail.length)
      .replace(/\s+/g, ' ')
      .replace(/\( /g, '(')
      .trim();
    if (depth !== 0 || signature === '') throw new Error(`unreadable signature in ${where}`);
    found.push(signature);
  }
  return found;
}

function cellsOf(chunk: string): string[] {
  return chunk
    .split(/<td\b/)
    .slice(1)
    .map((cell) => {
      const body = cell.slice(cell.indexOf('>') + 1);
      return body.replace(/<\/t[dr]>/g, '').replace(/\s+$/, '');
    });
}

function labelOf(cell: string): string {
  return cell
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tablesOf(body: string): string[] {
  return body
    .split(/<table\b/)
    .slice(1)
    .map((t) => t.slice(0, t.indexOf('</table>') < 0 ? undefined : t.indexOf('</table>')));
}

function readTable(table: string, where: string): Draft[] {
  const drafts: Draft[] = [];
  const head = /<thead>([\s\S]*?)<\/thead>/.exec(table)?.[1];
  const body = table.replace(/<thead>[\s\S]*?<\/thead>/, '');
  const rows = body.split(/<tr\b/).slice(1);
  if (head !== undefined) {
    const labels = head
      .split(/<t[dh]\b/)
      .slice(1)
      .map((c) => labelOf(c.slice(c.indexOf('>') + 1)));
    const paramColumn = labels.indexOf('Parameterization');
    const overloadColumn = labels.indexOf('Overload');
    if (paramColumn < 0 || overloadColumn < 0) throw new Error(`unknown table header in ${where}`);
    for (const row of rows) {
      const cells = cellsOf(row);
      for (const signature of signaturesOf(cells[overloadColumn] ?? '', where)) {
        drafts.push({ signature, parameterization: cells[paramColumn] ?? '', description: '' });
      }
    }
    return drafts;
  }
  let group: Draft[] = [];
  for (const row of rows) {
    const [labelCell, valueCell] = cellsOf(row);
    const label = labelOf(labelCell ?? '');
    if (label === 'Overload') {
      group = signaturesOf(valueCell ?? '', where).map((signature) => ({
        signature,
        parameterization: '',
        description: '',
      }));
      drafts.push(...group);
    } else if (label === 'Parameterization') {
      for (const draft of group) draft.parameterization = valueCell ?? '';
    } else if (label === 'Description') {
      for (const draft of group) draft.description = valueCell ?? '';
    }
  }
  return drafts;
}

function proseOf(body: readonly string[], afterFence: boolean): string {
  let i = 0;
  if (afterFence) {
    while (i < body.length && !/^```/.test(body[i] ?? '')) i += 1;
    i += 1;
    while (i < body.length && !/^```/.test(body[i] ?? '')) i += 1;
    i += 1;
  }
  const out: string[] = [];
  for (; i < body.length; i++) {
    const line = body[i] ?? '';
    if (/<table\b|<div\b|^```|<xmp/.test(line)) break;
    out.push(line);
  }
  return out.join('\n').trim();
}

export function readFunctions(
  lines: readonly string[],
  context: (where: string) => ConvertContext,
): FunctionReading {
  const reading: FunctionReading = {
    texts: new Map(),
    ids: new Map(),
    proseOnly: [],
    withoutText: [],
  };
  for (const section of sectionsOf(lines)) {
    if (!reading.ids.has(section.name)) reading.ids.set(section.name, section.id);
    const body = section.body.join('\n');
    const where = `${section.name} (${section.id})`;
    let drafts: Draft[] = [];
    let prose = '';
    if (body.includes('<table')) {
      drafts = tablesOf(body).flatMap((table) => readTable(table, where));
      prose = proseOf(section.body, false);
    } else {
      const fence = /^```wgsl\n([\s\S]*?)\n```/m.exec(body)?.[1] ?? '';
      drafts = signaturesOf(fence, where).map((signature) => ({
        signature,
        parameterization: '',
        description: '',
      }));
      prose = proseOf(section.body, true);
    }
    const sharedProse = drafts.every((d) => d.description === '') && prose !== '';
    if (sharedProse) reading.proseOnly.push(section.name);
    const overloads: SpecOverload[] = [];
    for (const draft of drafts) {
      const raw = sharedProse ? prose : draft.description;
      if (raw === '') continue;
      overloads.push({
        signature: draft.signature,
        parameterization:
          draft.parameterization === ''
            ? ''
            : toMarkdown(draft.parameterization, context(`${where} parameterization`)),
        description: toMarkdown(raw, context(`${where} description`)),
      });
    }
    if (overloads.length === 0) {
      reading.withoutText.push(section.name);
      continue;
    }
    const known = reading.texts.get(section.name);
    if (known === undefined) reading.texts.set(section.name, { family: section.family, overloads });
    else known.overloads.push(...overloads);
  }
  return reading;
}
