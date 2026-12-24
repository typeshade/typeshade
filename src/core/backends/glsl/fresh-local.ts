import { glslCannotSpell, inIdentifierCharacters } from '../../reserved-words.js';

export function glslSafeStem(base: string): string {
  if (!glslCannotSpell(base)) return base;
  const collapsed = inIdentifierCharacters(base);
  return `${collapsed.startsWith('_') ? 'ts' : 'ts_'}${collapsed}`;
}

export function freshLocal(base: string, taken: readonly string[]): string {
  const stem = glslSafeStem(base);
  if (!taken.includes(stem) && !glslCannotSpell(stem)) return stem;
  for (let i = 0; ; i++) {
    const candidate = `${stem}${i}`;
    if (!taken.includes(candidate) && !glslCannotSpell(candidate)) return candidate;
  }
}
