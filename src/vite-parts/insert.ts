const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const TOKEN = /^|\w+|[^\w\s]/g;

function vlq(value: number): string {
  let rest = value < 0 ? (-value << 1) | 1 : value << 1;
  let out = '';
  do {
    const digit = rest & 31;
    rest >>>= 5;
    out += BASE64[rest > 0 ? digit | 32 : digit];
  } while (rest > 0);
  return out;
}

export function insertedAt(id: string, code: string, at: number, text: string) {
  const before = code.slice(0, at).split('\n');
  const line = before.length - 1;
  const column = before[line]!.length;
  let lastLine = 0;
  let lastColumn = 0;
  const mappings = code
    .split('\n')
    .map((content, index) => {
      let lastGenerated = 0;
      return [...content.matchAll(TOKEN)]
        .map(({ index: from }) => {
          const generated = from + (index === line && from >= column ? text.length : 0);
          const segment =
            vlq(generated - lastGenerated) +
            vlq(0) +
            vlq(index - lastLine) +
            vlq(from - lastColumn);
          lastGenerated = generated;
          lastLine = index;
          lastColumn = from;
          return segment;
        })
        .join(',');
    })
    .join(';');
  return {
    code: code.slice(0, at) + text + code.slice(at),
    map: { version: 3, sources: [id], names: [], mappings },
  };
}
