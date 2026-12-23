const SIMPLE_TUPLE = /\[\n\s*((?:[^\n[\]{}]+,\n\s*)*[^\n[\]{}]+)\n\s*\]/g;

const MAPPED_TYPE = /\{\n\s*((?:[+-]?readonly )?\[[\w$]+ in [^\n]*;)\n\s*\}/g;

export function doubleQuoted(text: string): string {
  return text.replace(/'((?:[^'\\"]|\\.)*)'/g, '"$1"');
}

export function printedLikeTypeScript(text: string): string {
  let current = text;
  for (let previous = ''; previous !== current;) {
    previous = current;
    current = current.replace(
      SIMPLE_TUPLE,
      (_all, items: string) => `[${items.split(/,\n\s*/).join(', ')}]`,
    );
  }
  return doubleQuoted(current.replace(MAPPED_TYPE, '{ $1 }')).replaceAll(
    '[SymbolConstructor.',
    '[Symbol.',
  );
}
