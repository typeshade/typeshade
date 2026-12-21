export interface TsDocNamed {
  readonly name: string;
  readonly text: string;
}

export interface TsDocLink {
  readonly url: string;
  readonly text: string;
}

export interface TsDocParts {
  readonly summary: string;
  readonly typeParams?: readonly TsDocNamed[];
  readonly params?: readonly TsDocNamed[];
  readonly returns?: string;
  readonly remarks?: string;
  readonly example?: string;
  readonly see?: readonly TsDocLink[];
}

export const TSDOC_WIDTH = 100;

const isFenceLine = (line: string): boolean => line.trimStart().startsWith('```');

function wrapLine(line: string, width: number): string[] {
  if (line.length <= width || /^\s*(?:[-*>]|\d+\.)\s/.test(line)) return [line];
  const out: string[] = [];
  let current = '';
  for (const word of line.split(' ')) {
    if (current !== '' && current.length + 1 + word.length > width) {
      out.push(current);
      current = word;
    } else {
      current = current === '' ? word : `${current} ${word}`;
    }
  }
  return [...out, current];
}

export function wrapText(text: string, width: number): string[] {
  let inFence = false;
  return text.split('\n').flatMap((line) => {
    if (isFenceLine(line)) {
      inFence = !inFence;
      return [line];
    }
    return inFence ? [line] : wrapLine(line, width);
  });
}

function tagLines(tag: string, head: string, text: string, width: number): string[] {
  const lines = wrapText(`${head}${text}`, width - tag.length - 1);
  return lines.map((line, i) => (i === 0 ? `${tag} ${line}` : line));
}

export function renderTsDoc(parts: TsDocParts, indent = ''): string {
  const width = TSDOC_WIDTH - indent.length - 3;
  const body: string[] = [...wrapText(parts.summary, width)];
  const tags: string[] = [];
  for (const t of parts.typeParams ?? [])
    tags.push(...tagLines('@typeParam', `${t.name} `, t.text, width));
  for (const p of parts.params ?? []) tags.push(...tagLines('@param', `${p.name} `, p.text, width));
  if (parts.returns !== undefined) tags.push(...tagLines('@returns', '', parts.returns, width));
  if (parts.remarks !== undefined) tags.push(...tagLines('@remarks', '', parts.remarks, width));
  if (parts.example !== undefined) tags.push('@example', ...parts.example.split('\n'));
  for (const l of parts.see ?? []) tags.push(`@see {@link ${l.url} | ${l.text}}`);
  const all = tags.length === 0 ? body : [...body, '', ...tags];
  const text = all.join('\n');
  if (text.includes('*/')) throw new Error(`TSDoc text contains '*/': ${text}`);
  if (
    tags.length === 0 &&
    all.length === 1 &&
    `/** ${all[0]} */`.length + indent.length <= TSDOC_WIDTH
  )
    return `${indent}/** ${all[0]} */`;
  return [
    `${indent}/**`,
    ...all.map((l) => (l === '' ? `${indent} *` : `${indent} * ${l}`)),
    `${indent} */`,
  ].join('\n');
}
