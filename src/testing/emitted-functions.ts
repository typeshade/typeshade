function endOf(text: string, start: number): number {
  let depth = 0;
  for (let at = start; at < text.length; at++) {
    const c = text[at]!;
    if (c === '{' || c === '(') depth++;
    else if (c === '}' || c === ')') depth--;
    if (depth > 0) continue;
    if (c === ';' || (c === '}' && /^(?:\n|$)/.test(text.slice(at + 1, at + 2)))) return at + 1;
  }
  return text.length;
}

function topLevelPieces(program: string): readonly string[] {
  const text = program.replace(/^#.*$/gm, '');
  const pieces: string[] = [];
  for (let at = 0; at < text.length;) {
    const end = endOf(text, at);
    pieces.push(text.slice(at, end).trim());
    at = end;
  }
  return pieces;
}

const isFunction = (piece: string): boolean => piece.endsWith('}') && !piece.startsWith('struct ');

export const functionsOf = (program: string): readonly string[] =>
  topLevelPieces(program).filter(isFunction);

export function wgslFunctionsOf(wgsl: string, entry: string): readonly string[] {
  const texts = new Map(functionsOf(wgsl).map((text) => [/\bfn (\w+)/.exec(text)![1]!, text]));
  const reached = new Set<string>();
  const visit = (name: string): void => {
    if (reached.has(name)) return;
    reached.add(name);
    for (const call of texts.get(name)!.matchAll(/\b(\w+)\(/g))
      if (texts.has(call[1]!)) visit(call[1]!);
  };
  visit(entry);
  return [...reached].map((name) => texts.get(name)!);
}
