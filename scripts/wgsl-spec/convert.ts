import { decodeEntities } from './entities.js';

export const SPEC_URL = 'https://gpuweb.github.io/gpuweb/wgsl/';

export interface ConvertContext {
  readonly macros: Readonly<Record<string, string>>;
  readonly where: string;
}

const FENCE = '\u0002';
const BREAK = '\u0003';
const LEFTOVER_TAG =
  /<\/?(?:a|b|i|p|br|em|li|ol|ul|td|th|tr|sub|sup|xmp|var|code|span|div|dfn|table|thead|tbody|strong|blockquote)\b[^>]*>/;

function dedent(text: string): string {
  const lines = text.split('\n');
  const rest = lines.slice(1).filter((line) => line.trim() !== '');
  const indent = Math.min(...rest.map((line) => /^[ \t]*/.exec(line)?.[0].length ?? 0));
  const cut = Number.isFinite(indent) ? indent : 0;
  return lines
    .map((line, i) => (i === 0 ? line.trim() : line.slice(Math.min(cut, line.length))))
    .join('\n');
}

function dedentBlock(body: string): string {
  const lines = body.replace(/\s+$/, '').split('\n');
  while (lines.length > 0 && (lines[0] ?? '').trim() === '') lines.shift();
  const indents = lines
    .filter((l) => l.trim() !== '')
    .map((l) => /^[ \t]*/.exec(l)?.[0].length ?? 0);
  const cut = indents.length === 0 ? 0 : Math.min(...indents);
  return lines.map((l) => l.slice(Math.min(cut, l.length)).replace(/\s+$/, '')).join('\n');
}

function outsideCode(text: string, edit: (part: string) => string): string {
  return text
    .split(/(`[^`\n]*`)/)
    .map((part, i) => (i % 2 === 1 ? part : edit(part)))
    .join('');
}

function expandMacros(text: string, macros: Readonly<Record<string, string>>): string {
  return text.replace(/\[([A-Z][A-Z0-9]*)\]/g, (whole, name: string) => macros[name] ?? whole);
}

function stashFences(text: string, fences: string[]): string {
  const keep = (lang: string, body: string): string => {
    fences.push(`\`\`\`${lang}\n${dedentBlock(body)}\n\`\`\``);
    return `\n${FENCE}${String(fences.length - 1)}${FENCE}\n`;
  };
  return text
    .replace(/<xmp[^>]*>([\s\S]*?)<\/xmp>/g, (_w, body: string) => keep('wgsl', body))
    .replace(
      /^[ \t]*```([^\n]*)\n([\s\S]*?)\n[ \t]*```[ \t]*$/gm,
      (_w, lang: string, body: string) => keep(lang.trim(), body),
    );
}

function convertLists(text: string): string {
  const stack: { kind: string; count: number }[] = [];
  return text.replace(/\s*<(\/?)(ul|ol|li)\b[^>]*>[ \t]*/g, (_w, close: string, tag: string) => {
    if (tag === 'li') {
      if (close !== '') return '';
      const top = stack[stack.length - 1];
      if (top === undefined) return '';
      top.count += 1;
      const marker = top.kind === 'ol' ? `${String(top.count)}. ` : '- ';
      return `\n${'  '.repeat(stack.length - 1)}${marker}`;
    }
    if (close === '') {
      stack.push({ kind: tag, count: 0 });
      return '';
    }
    stack.pop();
    return '\n';
  });
}

function convertBlockquotes(text: string): string {
  return text.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/g, (_w, body: string) => {
    const quoted = body
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '')
      .map((line) => `> ${line}`);
    return `\n\n${quoted.join('\n')}\n\n`;
  });
}

function convertInline(text: string): string {
  return text
    .replace(/<sup>([\s\S]*?)<\/sup>/g, '^($1)')
    .replace(/<sub>([\s\S]*?)<\/sub>/g, '_($1)')
    .replace(/<(?:em|i)>([\s\S]*?)<\/(?:em|i)>/g, '*$1*')
    .replace(/<(?:b|strong)>([\s\S]*?)<\/(?:b|strong)>/g, '**$1**')
    .replace(
      /<(?:code|var)\b[^>]*>([\s\S]*?)<\/(?:code|var)>/g,
      (_w, body: string) => `\`${body.replace(/`/g, '')}\``,
    )
    .replace(/<\/?p\b[^>]*>/g, '\n\n')
    .replace(/<\/?(?:div|span|dfn|a)\b[^>]*>/g, '');
}

function convertBikeshed(text: string): string {
  const withLinks = text
    .replace(/\[\[#([\w.-]+)\|([^\]]*)\]\]/g, `[$2](${SPEC_URL}#$1)`)
    .replace(/\[\[#([\w.-]+)\]\]/g, `[§ $1](${SPEC_URL}#$1)`)
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[!?([^\]]*)\]\]/g, '$1')
    .replace(/\[=([^=\]]*)=\]/g, (_w, body: string) => {
      const bar = body.indexOf('|');
      if (bar >= 0) return body.slice(bar + 1);
      return body.slice(body.lastIndexOf('/') + 1);
    })
    .replace(/\{\{([^}]*)\}\}/g, (_w, body: string) => body.slice(body.lastIndexOf('/') + 1));
  return outsideCode(withLinks, (part) => part.replace(/\|([A-Za-z_]\w*)\|/g, '`$1`'));
}

function reflow(text: string): string[] {
  const out: string[] = [];
  const indents: number[] = [];
  let hardBreak = false;
  for (const raw of text.split('\n')) {
    const ends = raw.endsWith(BREAK);
    const line = raw.split(BREAK).join('').replace(/\s+$/, '');
    const trimmed = line.trim();
    if (trimmed === '') {
      out.push('');
      indents.length = 0;
      hardBreak = false;
      continue;
    }
    const item = /^(\s*)([*-]|\d+\.)\s+(.*)$/.exec(line);
    const previous = out[out.length - 1] ?? '';
    if (item !== null) {
      const indent = (item[1] ?? '').length;
      while (indents.length > 0 && (indents[indents.length - 1] ?? 0) > indent) indents.pop();
      if (indents.length === 0 || (indents[indents.length - 1] ?? 0) < indent) indents.push(indent);
      out.push(`${'  '.repeat(indents.length - 1)}${item[2] ?? ''} ${item[3] ?? ''}`);
    } else if (trimmed.startsWith('>')) {
      const body = trimmed.replace(/^>\s*/, '');
      if (previous.startsWith('>') && !hardBreak) out[out.length - 1] = `${previous} ${body}`;
      else out.push(`> ${body}`);
    } else if (trimmed.startsWith(FENCE)) {
      out.push(trimmed);
      indents.length = 0;
    } else if (previous === '' || hardBreak || previous.startsWith(FENCE)) {
      out.push(trimmed);
    } else {
      out[out.length - 1] = `${previous} ${trimmed}`;
    }
    hardBreak = ends;
  }
  return out;
}

export function toMarkdown(raw: string, ctx: ConvertContext): string {
  const fences: string[] = [];
  let text = dedent(expandMacros(raw, ctx.macros).replace(/<!--[\s\S]*?-->/g, ''));
  text = stashFences(text, fences);
  text = text.replace(/<br\s*\/?>[ \t]*\n?/g, `${BREAK}\n`);
  text = convertInline(convertBlockquotes(convertLists(text)));
  text = convertBikeshed(text);
  const joined = reflow(text)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (LEFTOVER_TAG.test(joined)) {
    throw new Error(
      `markup left after conversion in ${ctx.where}: ${LEFTOVER_TAG.exec(joined)?.[0] ?? ''}`,
    );
  }
  const decoded = decodeEntities(joined, ctx.where);
  const restored = decoded.replace(
    new RegExp(`${FENCE}(\\d+)${FENCE}`, 'g'),
    (_w, i: string) => fences[Number(i)] ?? '',
  );
  return restored.split('*/').join('*\\/');
}
