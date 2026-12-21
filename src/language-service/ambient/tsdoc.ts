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

const wrapped = new Map<string, readonly string[]>();

function wrapText(text: string, width: number): readonly string[] {
  let inFence = false;
  return text.split('\n').flatMap((line) => {
    if (isFenceLine(line)) {
      inFence = !inFence;
      return [line];
    }
    return inFence ? [line] : wrapLine(line, width);
  });
}

function block(indent: string, tag: string, head: string, text: string): readonly string[] {
  const key = `${indent}|${tag}|${head}|${text}`;
  const known = wrapped.get(key);
  if (known !== undefined) return known;
  if (`${head}${text}`.includes('*/')) throw new Error(`TSDoc text contains '*/': ${text}`);
  const width = TSDOC_WIDTH - indent.length - 3;
  const lines = wrapText(`${head}${text}`, tag === '' ? width : width - tag.length - 1).map(
    (line, i) => (i === 0 && tag !== '' ? `${tag} ${line}` : line),
  );
  const decorated = lines.map((line) => (line === '' ? `${indent} *` : `${indent} * ${line}`));
  wrapped.set(key, decorated);
  return decorated;
}

export function renderTsDoc(parts: TsDocParts, indent = ''): string {
  const body = block(indent, '', '', parts.summary);
  const tags: string[] = [];
  for (const t of parts.typeParams ?? [])
    tags.push(...block(indent, '@typeParam', `${t.name} `, t.text));
  for (const p of parts.params ?? []) tags.push(...block(indent, '@param', `${p.name} `, p.text));
  if (parts.returns !== undefined) tags.push(...block(indent, '@returns', '', parts.returns));
  if (parts.remarks !== undefined) tags.push(...block(indent, '@remarks', '', parts.remarks));
  if (parts.example !== undefined)
    tags.push(...block(indent, '', '', '@example\n' + parts.example));
  for (const l of parts.see ?? []) {
    const see = `@see {@link ${l.url} | ${l.text}}`;
    if (see.includes('*/')) throw new Error(`TSDoc text contains '*/': ${see}`);
    tags.push(`${indent} * ${see}`);
  }
  if (
    tags.length === 0 &&
    body.length === 1 &&
    `${indent}/** ${parts.summary} */`.length <= TSDOC_WIDTH
  )
    return `${indent}/** ${parts.summary} */`;
  return [
    `${indent}/**`,
    ...body,
    ...(tags.length === 0 ? [] : [`${indent} *`, ...tags]),
    `${indent} */`,
  ].join('\n');
}
