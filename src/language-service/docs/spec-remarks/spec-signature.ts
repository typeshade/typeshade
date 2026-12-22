export interface SpecParameter {
  readonly name: string;
  readonly type: string;
}

export interface SpecSignature {
  readonly name: string;
  readonly parameters: readonly SpecParameter[];
  readonly result: string;
}

export function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '<' || c === '(') depth++;
    else if (c === '>' || c === ')') depth--;
    else if (c === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter((part) => part !== '');
}

function expandedEllipsis(parts: readonly string[]): string[] {
  return parts.flatMap((part, i) => {
    if (part !== '...') return [part];
    const before = /^(\D+)(\d+)\s*:\s*(.+)$/s.exec(parts[i - 1] ?? '');
    const after = /^\D+(\d+)\s*:/.exec(parts[i + 1] ?? '');
    if (before === null || after === null) return [part];
    const [, prefix, first, type] = before;
    return Array.from(
      { length: Number(after[1]) - Number(first) - 1 },
      (_, k) => `${prefix!}${String(Number(first) + 1 + k)} : ${type!}`,
    );
  });
}

export function parseSpecSignature(text: string): SpecSignature {
  const m = /^fn\s+(\w+)\s*(?:<[^(]*>)?\s*\((.*)\)\s*(?:->\s*(.+))?$/s.exec(text.trim());
  if (m === null) throw new Error(`spec-remarks: cannot read the signature ${text}`);
  const parameters = expandedEllipsis(splitTopLevel(m[2]!, ',')).map((part): SpecParameter => {
    const p = /^(\w+)\s*:\s*(.+)$/s.exec(part);
    if (p === null) throw new Error(`spec-remarks: cannot read the parameter ${part} of ${text}`);
    return { name: p[1]!, type: p[2]!.trim() };
  });
  return { name: m[1]!, parameters, result: (m[3] ?? '').trim() };
}

export function signatureLine(signature: SpecSignature, names: readonly string[]): string {
  const parameters = signature.parameters.map((p, i) => `${names[i] ?? p.name}: ${p.type}`);
  const result = signature.result === '' ? '' : ` -> ${signature.result}`;
  return `fn ${signature.name}(${parameters.join(', ')})${result}`;
}
